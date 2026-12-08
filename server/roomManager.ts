import crypto from 'node:crypto';
import { chooseBotOpeningMove, chooseBotTurnAction } from '../src/engine/botAI';
import {
  applyTurnAction,
  createMatch,
  declareBute,
  normalizeWildcardPoints,
  startNextRound,
  submitOpeningRun,
} from '../src/engine/gameEngine';
import {
  BOT_PERSONAS,
  EXTREME_BOT_POOL,
  STANDARD_BOT_IDS,
  getBotAvatarId,
} from '../src/engine/botPersonalities';
import type { BotPersonaId, Card, GameState, TurnAction } from '../src/engine/types';
import { getTableEmote, type EmoteId } from '../src/network/emotes';
import { getProfileWinRate, isValidAvatarId, normalizeUserId, type AvatarId } from '../src/profile/profileStore';
import { AccountStore } from './accountStore';
import type { LeaderboardPeriod } from '../src/profile/leaderboard';
import type {
  MicMode,
  NightParticipantStats,
  OnlineRoomSnapshot,
  OnlineSeatSummary,
  OnlineSpectatorSummary,
  PublicPlayerDirectoryEntry,
  RoomBotMode,
  RtcSignalPayload,
  ServerWsMessage,
} from '../src/network/protocol';

export const DEFAULT_ROOM_IDLE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_EMPTY_GRACE_MS = 10 * 60 * 1000; // 10 minutes grace for signal drops / app closes
export const DEFAULT_MAX_ROOMS = 200;
export const DEFAULT_MAX_SPECTATORS = 4;
export const DEFAULT_DISCONNECT_BOT_GRACE_MS = 6 * 1000; // 6s before AI steps in for offline seat
export const DEFAULT_BACKGROUND_BOT_GRACE_MS = 12 * 1000; // 12s when user switches app before AI takes over
export const DEFAULT_TURN_AFK_TIMEOUT_MS = 90 * 1000; // 90s idle timeout while active in foreground
export const DEFAULT_OPENING_AFK_TIMEOUT_MS = 120 * 1000; // 120s opening idle timeout for 21-card planning

const SEAT_IDS = ['p1', 'p2', 'p3', 'p4'] as const;
const DEFAULT_BOT_NAMES = ['Bot Budi', 'Bot Sari', 'Bot Raka', 'Bot Dewi'] as const;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface ClientConnection {
  id: string;
  send: (msg: ServerWsMessage) => void;
  close?: () => void;
}

interface InternalSeat {
  seatId: 'p1' | 'p2' | 'p3' | 'p4';
  seatIndex: number;
  name: string;
  avatarId?: AvatarId;
  userId?: string;
  botPersonaId?: BotPersonaId;
  isBot: boolean;
  aiControlled: boolean;
  aiTakeoverReason: 'OFFLINE' | 'AFK' | null;
  inBackground: boolean;
  sessionToken: string | null;
  connId: string | null;
  voiceMode: MicMode;
  isSpeaking: boolean;
  lastEmoteAt: number;
  lastActivityAt?: number;
}

interface InternalSpectator {
  spectatorId: string;
  name: string;
  avatarId?: AvatarId;
  userId?: string;
  username?: string;
  sessionToken: string;
  connId: string | null;
  voiceMode: MicMode;
  isSpeaking: boolean;
  lastEmoteAt: number;
}

interface InternalRoom {
  roomCode: string;
  targetScore: 100 | 150 | 200;
  wildcardPointValue: number;
  botSpeedMs: number;
  botMode: RoomBotMode;
  status: 'LOBBY' | 'IN_GAME';
  hostSeatId: 'p1' | 'p2' | 'p3' | 'p4';
  seats: InternalSeat[];
  spectators: InternalSpectator[];
  nextSpectatorNum: number;
  gameState: GameState | null;
  turnStartedAt: number;
  createdAt: number;
  lastActivityAt: number;
  allDisconnectedAt: number | null;
  timers: ReturnType<typeof setTimeout>[];
  seatTakeoverTimers: Map<string, ReturnType<typeof setTimeout>>;
  nightStats: Map<string, NightParticipantStats>;
  nightRoundsCompleted: number;
  rotationCount: number;
  lastRotationNote: string | null;
}

export interface RoomManagerOptions {
  now?: () => number;
  idleTtlMs?: number;
  emptyGraceMs?: number;
  maxRooms?: number;
  openingDealGraceMs?: number;
  disconnectBotGraceMs?: number;
  backgroundBotGraceMs?: number;
  turnAfkTimeoutMs?: number;
  openingAfkTimeoutMs?: number;
  disableTimers?: boolean;
  accountStore?: AccountStore;
}

const BOT_PACE_WEIGHT: Record<string, number> = {
  p1: 1.0,
  p2: 1.05,
  p3: 0.88,
  p4: 1.18,
};

function sanitizePlayerName(raw: string, fallback: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned || fallback;
}

function makeHiddenCard(id: string): Card {
  return {
    id,
    suit: 'SPADES',
    rank: '2',
    isWildcard: false,
    pointValue: 0,
  };
}

/**
 * Strips opponent hands and hidden deck from GameState so clients only ever
 * receive card counts for opponents and real cards only for their own seat.
 */
export function sanitizeGameStateForSeat(
  state: GameState,
  viewerSeatId: string
): GameState {
  const revealAllDead = state.phase === 'ROUND_OVER';
  return {
    ...state,
    remainingDeck: [],
    players: state.players.map((p) => {
      if (p.id === viewerSeatId) {
        return p;
      }
      return {
        ...p,
        hand: p.hand.map((_, idx) => makeHiddenCard(`hidden-${p.id}-h-${idx}`)),
        deadCards: revealAllDead
          ? p.deadCards
          : p.deadCards.map((_, idx) => makeHiddenCard(`hidden-${p.id}-d-${idx}`)),
      };
    }),
  };
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly connToRoom = new Map<
    string,
    {
      roomCode: string;
      seatId: 'p1' | 'p2' | 'p3' | 'p4' | null;
      spectatorId: string | null;
      conn: ClientConnection;
    }
  >();
  private readonly directoryByUserId = new Map<
    string,
    {
      entry: Omit<PublicPlayerDirectoryEntry, 'online' | 'roomCode'>;
      conn: ClientConnection | null;
      lastSeenAt: number;
    }
  >();
  private readonly userIdByConnId = new Map<string, string>();
  private readonly accountStore: AccountStore;
  private readonly now: () => number;
  private readonly idleTtlMs: number;
  private readonly emptyGraceMs: number;
  private readonly maxRooms: number;
  private readonly openingDealGraceMs: number;
  private readonly disconnectBotGraceMs: number;
  private readonly backgroundBotGraceMs: number;
  private readonly turnAfkTimeoutMs: number;
  private readonly openingAfkTimeoutMs: number;
  private readonly disableTimers: boolean;

  constructor(options: RoomManagerOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_ROOM_IDLE_TTL_MS;
    this.emptyGraceMs = options.emptyGraceMs ?? DEFAULT_EMPTY_GRACE_MS;
    this.maxRooms = options.maxRooms ?? DEFAULT_MAX_ROOMS;
    this.openingDealGraceMs = options.openingDealGraceMs ?? 1500;
    this.disconnectBotGraceMs = options.disconnectBotGraceMs ?? DEFAULT_DISCONNECT_BOT_GRACE_MS;
    this.backgroundBotGraceMs = options.backgroundBotGraceMs ?? DEFAULT_BACKGROUND_BOT_GRACE_MS;
    this.turnAfkTimeoutMs = options.turnAfkTimeoutMs ?? DEFAULT_TURN_AFK_TIMEOUT_MS;
    this.openingAfkTimeoutMs = options.openingAfkTimeoutMs ?? DEFAULT_OPENING_AFK_TIMEOUT_MS;
    this.disableTimers = options.disableTimers ?? false;
    this.accountStore = options.accountStore ?? new AccountStore();

    for (const acc of this.accountStore.getAllSyncedSnapshots()) {
      this.directoryByUserId.set(acc.userId, {
        entry: {
          userId: acc.userId,
          displayName: acc.displayName,
          username: acc.username,
          avatarId: acc.avatarId,
          winRate: getProfileWinRate(acc.stats),
          roundsPlayed: acc.stats.roundsPlayed,
        },
        conn: null,
        lastSeenAt: acc.updatedAt,
      });
    }
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getConnectionCount(): number {
    return this.connToRoom.size;
  }

  getRoomRawState(roomCode: string): GameState | null {
    return this.rooms.get(roomCode.toUpperCase())?.gameState ?? null;
  }

  createRoom(
    conn: ClientConnection,
    params: {
      playerName: string;
      avatarId?: AvatarId;
      userId?: string;
      username?: string;
      targetScore: 100 | 150 | 200;
      wildcardPointValue?: number;
      botSpeedMs: number;
      botMode?: RoomBotMode;
    }
  ): { roomCode: string; seatId: 'p1' | 'p2' | 'p3' | 'p4'; sessionToken: string } {
    this.detachConnection(conn.id, false);
    this.sweepExpiredRooms();

    if (this.rooms.size >= this.maxRooms) {
      throw new Error('Server room sedang penuh. Coba beberapa saat lagi.');
    }

    const roomCode = this.generateUniqueCode();
    const sessionToken = crypto.randomBytes(16).toString('hex');
    const hostName = sanitizePlayerName(params.playerName, 'Host');
    const targetScore: 100 | 150 | 200 =
      params.targetScore === 100 || params.targetScore === 200
        ? params.targetScore
        : 150;
    const wildcardPointValue = normalizeWildcardPoints(params.wildcardPointValue);
    const botSpeedMs = Math.max(300, Math.min(2000, Math.round(params.botSpeedMs || 900)));
    const botMode: RoomBotMode = params.botMode === 'TONGKRONGAN' ? 'TONGKRONGAN' : 'STANDARD';

    const nowMs = this.now();
    const hostAvatar = isValidAvatarId(params.avatarId) ? params.avatarId : undefined;
    const explicitUserId = normalizeUserId(params.userId ?? '');
    if (explicitUserId && !this.userIdByConnId.has(conn.id)) {
      this.registerProfile(conn, {
        userId: explicitUserId,
        displayName: hostName,
        username: params.username,
        avatarId: hostAvatar,
      });
    }
    const hostUserId = this.userIdByConnId.get(conn.id) ?? (explicitUserId || undefined);
    const seats: InternalSeat[] = SEAT_IDS.map((seatId, idx) =>
      idx === 0
        ? {
            seatId,
            seatIndex: idx,
            name: hostName,
            avatarId: hostAvatar,
            userId: hostUserId,
            isBot: false,
            aiControlled: false,
            aiTakeoverReason: null,
            inBackground: false,
            sessionToken,
            connId: conn.id,
            voiceMode: 'OFF',
            isSpeaking: false,
            lastEmoteAt: 0,
          }
        : {
            seatId,
            seatIndex: idx,
            name: DEFAULT_BOT_NAMES[idx] ?? `Bot ${idx + 1}`,
            isBot: true,
            aiControlled: false,
            aiTakeoverReason: null,
            inBackground: false,
            sessionToken: null,
            connId: null,
            voiceMode: 'OFF',
            isSpeaking: false,
            lastEmoteAt: 0,
          }
    );

    const room: InternalRoom = {
      roomCode,
      targetScore,
      wildcardPointValue,
      botSpeedMs,
      botMode,
      status: 'LOBBY',
      hostSeatId: 'p1',
      seats,
      spectators: [],
      nextSpectatorNum: 1,
      gameState: null,
      turnStartedAt: nowMs,
      createdAt: nowMs,
      lastActivityAt: nowMs,
      allDisconnectedAt: null,
      timers: [],
      seatTakeoverTimers: new Map(),
      nightStats: new Map(),
      nightRoundsCompleted: 0,
      rotationCount: 0,
      lastRotationNote: null,
    };

    this.applyBotPersonasToRoomSeats(room);
    this.rooms.set(roomCode, room);
    this.connToRoom.set(conn.id, { roomCode, seatId: 'p1', spectatorId: null, conn });

    conn.send({
      type: 'SESSION_JOINED',
      credentials: { roomCode, seatId: 'p1', sessionToken },
      room: this.buildSnapshot(room, 'p1', null),
    });

    return { roomCode, seatId: 'p1', sessionToken };
  }

  joinRoom(
    conn: ClientConnection,
    params: {
      roomCode: string;
      playerName: string;
      avatarId?: AvatarId;
      userId?: string;
      username?: string;
    }
  ): {
    roomCode: string;
    seatId: 'p1' | 'p2' | 'p3' | 'p4';
    spectatorId?: string;
    isSpectator?: boolean;
    sessionToken: string;
  } {
    this.detachConnection(conn.id, false);
    this.sweepExpiredRooms();

    const code = params.roomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new Error(`Room "${code}" tidak ditemukan atau sudah berakhir.`);
    }

    const emptySeat =
      room.status === 'LOBBY'
        ? room.seats.find((s) => s.isBot && s.sessionToken === null)
        : undefined;

    const sessionToken = crypto.randomBytes(16).toString('hex');
    const cleanAvatar = isValidAvatarId(params.avatarId) ? params.avatarId : undefined;
    const explicitUserId = normalizeUserId(params.userId ?? '');

    if (emptySeat) {
      emptySeat.isBot = false;
      emptySeat.botPersonaId = undefined;
      emptySeat.aiControlled = false;
      emptySeat.aiTakeoverReason = null;
      emptySeat.inBackground = false;
      emptySeat.name = sanitizePlayerName(
        params.playerName,
        `Pemain ${emptySeat.seatIndex + 1}`
      );
      emptySeat.avatarId = cleanAvatar;
      if (explicitUserId && !this.userIdByConnId.has(conn.id)) {
        this.registerProfile(conn, {
          userId: explicitUserId,
          displayName: emptySeat.name,
          username: params.username,
          avatarId: emptySeat.avatarId,
        });
      }
      emptySeat.userId = this.userIdByConnId.get(conn.id) ?? (explicitUserId || undefined);
      emptySeat.sessionToken = sessionToken;
      emptySeat.connId = conn.id;

      room.lastActivityAt = this.now();
      room.allDisconnectedAt = null;
      this.connToRoom.set(conn.id, {
        roomCode: code,
        seatId: emptySeat.seatId,
        spectatorId: null,
        conn,
      });

      conn.send({
        type: 'SESSION_JOINED',
        credentials: { roomCode: code, seatId: emptySeat.seatId, sessionToken },
        room: this.buildSnapshot(room, emptySeat.seatId, null),
      });
      this.broadcastRoomState(room, conn.id);

      return { roomCode: code, seatId: emptySeat.seatId, sessionToken };
    }

    // Room has 4 players seated or match is already running -> let 5th+ friend join as Spectator
    if (room.spectators.length >= DEFAULT_MAX_SPECTATORS) {
      throw new Error('Room dan bangku penonton sudah penuh (maks 4 pemain + 4 penonton).');
    }

    const spectatorId = `spec-${room.nextSpectatorNum++}`;
    const specName = sanitizePlayerName(params.playerName, `Penonton ${room.spectators.length + 1}`);
    if (explicitUserId && !this.userIdByConnId.has(conn.id)) {
      this.registerProfile(conn, {
        userId: explicitUserId,
        displayName: specName,
        username: params.username,
        avatarId: cleanAvatar,
      });
    }
    const specUserId = this.userIdByConnId.get(conn.id) ?? (explicitUserId || undefined);
    const spectator: InternalSpectator = {
      spectatorId,
      name: specName,
      avatarId: cleanAvatar,
      userId: specUserId,
      username: params.username?.trim().slice(0, 20),
      sessionToken,
      connId: conn.id,
      voiceMode: 'OFF',
      isSpeaking: false,
      lastEmoteAt: 0,
    };
    room.spectators.push(spectator);
    room.lastActivityAt = this.now();
    room.allDisconnectedAt = null;
    this.connToRoom.set(conn.id, { roomCode: code, seatId: null, spectatorId, conn });

    conn.send({
      type: 'SESSION_JOINED',
      credentials: {
        roomCode: code,
        seatId: 'p1',
        spectatorId,
        isSpectator: true,
        inGame: room.status === 'IN_GAME',
        sessionToken,
      },
      room: this.buildSnapshot(room, 'p1', spectatorId),
    });
    this.broadcastRoomState(room, conn.id);

    return {
      roomCode: code,
      seatId: 'p1',
      spectatorId,
      isSpectator: true,
      sessionToken,
    };
  }

  reconnectRoom(
    conn: ClientConnection,
    params: {
      roomCode: string;
      seatId: 'p1' | 'p2' | 'p3' | 'p4';
      spectatorId?: string;
      sessionToken: string;
    }
  ): void {
    const code = params.roomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      conn.send({
        type: 'ROOM_CLOSED',
        reason: 'Room sudah berakhir atau tidak ditemukan.',
      });
      return;
    }

    if (params.spectatorId) {
      const spec = room.spectators.find(
        (sp) => sp.spectatorId === params.spectatorId && sp.sessionToken === params.sessionToken
      );
      // Note: if spectator was promoted to a human seat during Kalah Gantian while offline, find seat by sessionToken!
      const promotedSeat = room.seats.find(
        (s) => !s.isBot && s.sessionToken === params.sessionToken
      );
      if (promotedSeat) {
        this.attachReconnectedSeat(conn, room, promotedSeat, params.sessionToken);
        return;
      }
      if (!spec) {
        conn.send({
          type: 'ROOM_CLOSED',
          reason: 'Sesi penonton tidak valid atau sudah berakhir.',
        });
        return;
      }
      if (spec.connId && spec.connId !== conn.id) {
        this.connToRoom.delete(spec.connId);
      }
      this.detachConnection(conn.id, false);
      spec.connId = conn.id;
      room.lastActivityAt = this.now();
      room.allDisconnectedAt = null;
      this.connToRoom.set(conn.id, {
        roomCode: code,
        seatId: null,
        spectatorId: spec.spectatorId,
        conn,
      });
      conn.send({
        type: 'SESSION_JOINED',
        credentials: {
          roomCode: code,
          seatId: 'p1',
          spectatorId: spec.spectatorId,
          isSpectator: true,
          inGame: room.status === 'IN_GAME',
          sessionToken: params.sessionToken,
        },
        room: this.buildSnapshot(room, 'p1', spec.spectatorId),
      });
      this.broadcastRoomState(room, conn.id);
      return;
    }

    // Check by seatId, or fallback by sessionToken in case player rotated into spectator slot
    const seat = room.seats.find(
      (s) => s.seatId === params.seatId && !s.isBot && s.sessionToken === params.sessionToken
    );
    if (!seat) {
      const rotatedSpec = room.spectators.find((sp) => sp.sessionToken === params.sessionToken);
      if (rotatedSpec) {
        if (rotatedSpec.connId && rotatedSpec.connId !== conn.id) {
          this.connToRoom.delete(rotatedSpec.connId);
        }
        this.detachConnection(conn.id, false);
        rotatedSpec.connId = conn.id;
        room.lastActivityAt = this.now();
        room.allDisconnectedAt = null;
        this.connToRoom.set(conn.id, {
          roomCode: code,
          seatId: null,
          spectatorId: rotatedSpec.spectatorId,
          conn,
        });
        conn.send({
          type: 'SESSION_JOINED',
          credentials: {
            roomCode: code,
            seatId: 'p1',
            spectatorId: rotatedSpec.spectatorId,
            isSpectator: true,
            inGame: room.status === 'IN_GAME',
            sessionToken: params.sessionToken,
          },
          room: this.buildSnapshot(room, 'p1', rotatedSpec.spectatorId),
        });
        this.broadcastRoomState(room, conn.id);
        return;
      }

      conn.send({
        type: 'ROOM_CLOSED',
        reason: 'Sesi room tidak valid atau sudah digantikan.',
      });
      return;
    }

    this.attachReconnectedSeat(conn, room, seat, params.sessionToken);
  }

  private attachReconnectedSeat(
    conn: ClientConnection,
    room: InternalRoom,
    seat: InternalSeat,
    sessionToken: string
  ): void {
    // Detach stale previous socket for this seat if still registered
    if (seat.connId && seat.connId !== conn.id) {
      this.connToRoom.delete(seat.connId);
    }
    this.detachConnection(conn.id, false);

    seat.connId = conn.id;
    seat.inBackground = false;
    seat.aiControlled = false;
    seat.aiTakeoverReason = null;
    this.clearSeatTakeoverTimer(room, seat.seatId);
    if (!seat.userId) {
      seat.userId = this.userIdByConnId.get(conn.id);
    }
    room.lastActivityAt = this.now();
    room.allDisconnectedAt = null;
    this.connToRoom.set(conn.id, {
      roomCode: room.roomCode,
      seatId: seat.seatId,
      spectatorId: null,
      conn,
    });

    conn.send({
      type: 'SESSION_JOINED',
      credentials: {
        roomCode: room.roomCode,
        seatId: seat.seatId,
        inGame: room.status === 'IN_GAME',
        sessionToken,
      },
      room: this.buildSnapshot(room, seat.seatId, null),
    });
    this.broadcastRoomState(room, conn.id);

    if (room.status === 'IN_GAME') {
      this.scheduleBots(room);
    }
  }

  leaveRoom(connId: string): void {
    this.detachConnection(connId, true);
  }

  handlePlayerPresence(connId: string, active: boolean): void {
    const entry = this.connToRoom.get(connId);
    if (!entry) return;
    const room = this.rooms.get(entry.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.seatId === entry.seatId);
    if (!seat || seat.isBot || seat.connId !== connId) return;

    seat.inBackground = !active;
    room.lastActivityAt = this.now();

    if (active) {
      seat.lastActivityAt = this.now();
      this.clearSeatTakeoverTimer(room, seat.seatId);
      if (seat.aiControlled) {
        seat.aiControlled = false;
        seat.aiTakeoverReason = null;
        this.broadcastRoomState(room);
        if (room.status === 'IN_GAME') {
          this.scheduleBots(room);
        }
      }
      return;
    }

    if (room.status === 'IN_GAME' && !seat.aiControlled) {
      this.scheduleSeatTakeover(room, seat, 'AFK', this.backgroundBotGraceMs);
    }
  }

  handlePlayerActivity(connId: string): void {
    const entry = this.connToRoom.get(connId);
    if (!entry) return;
    const room = this.rooms.get(entry.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.seatId === entry.seatId);
    if (!seat || seat.isBot || seat.connId !== connId) return;

    const nowMs = this.now();
    seat.inBackground = false;
    seat.lastActivityAt = nowMs;
    room.lastActivityAt = nowMs;
  }

  resumeHumanControl(connId: string): void {
    const { room, seat } = this.requireMembership(connId);
    if (seat.isBot) return;

    seat.inBackground = false;
    this.clearSeatTakeoverTimer(room, seat.seatId);
    const changed = seat.aiControlled || seat.aiTakeoverReason !== null;
    seat.aiControlled = false;
    seat.aiTakeoverReason = null;
    room.lastActivityAt = this.now();

    if (changed) {
      this.broadcastRoomState(room);
    }
    if (room.status === 'IN_GAME') {
      this.scheduleBots(room);
    }
  }

  handleDisconnect(connId: string): void {
    const userId = this.userIdByConnId.get(connId);
    if (userId) {
      this.userIdByConnId.delete(connId);
      const record = this.directoryByUserId.get(userId);
      if (record && record.conn?.id === connId) {
        record.conn = null;
        record.lastSeenAt = this.now();
      }
    }
    this.detachConnection(connId, false);
  }

  registerProfile(
    conn: ClientConnection,
    params: {
      userId: string;
      displayName: string;
      username?: string;
      avatarId?: AvatarId;
      winRate?: number;
      roundsPlayed?: number;
    }
  ): void {
    const userId = normalizeUserId(params.userId);
    if (!userId) return;

    const prevUserId = this.userIdByConnId.get(conn.id);
    if (prevUserId && prevUserId !== userId) {
      const prevRec = this.directoryByUserId.get(prevUserId);
      if (prevRec && prevRec.conn?.id === conn.id) {
        prevRec.conn = null;
      }
    }

    this.userIdByConnId.set(conn.id, userId);
    const activeRoomRef = this.connToRoom.get(conn.id);
    if (activeRoomRef) {
      const activeRoom = this.rooms.get(activeRoomRef.roomCode);
      const seat = activeRoom?.seats.find((s) => s.seatId === activeRoomRef.seatId);
      if (seat && !seat.isBot) {
        seat.userId = userId;
      }
    }
    this.directoryByUserId.set(userId, {
      entry: {
        userId,
        displayName: sanitizePlayerName(params.displayName, userId),
        username: params.username?.trim().slice(0, 20),
        avatarId: isValidAvatarId(params.avatarId) ? params.avatarId : 'cap',
        winRate:
          typeof params.winRate === 'number' && Number.isFinite(params.winRate)
            ? Math.max(0, Math.min(100, Math.round(params.winRate)))
            : 0,
        roundsPlayed:
          typeof params.roundsPlayed === 'number' && params.roundsPlayed >= 0
            ? Math.floor(params.roundsPlayed)
            : 0,
      },
      conn,
      lastSeenAt: this.now(),
    });
  }

  private toPublicDirectoryEntry(userId: string): PublicPlayerDirectoryEntry | null {
    const rec = this.directoryByUserId.get(userId);
    const stored = this.accountStore.getPublicProfile(userId);
    if (!rec && !stored) return null;

    const online = Boolean(rec?.conn);
    let roomCode: string | null = null;
    if (rec?.conn) {
      const roomRef = this.connToRoom.get(rec.conn.id);
      if (roomRef) {
        const room = this.rooms.get(roomRef.roomCode);
        if (room && room.status === 'LOBBY') {
          roomCode = room.roomCode;
        }
      }
    }
    return {
      userId: stored?.userId ?? rec!.entry.userId,
      displayName: stored?.displayName ?? rec!.entry.displayName,
      username: stored?.username ?? rec!.entry.username,
      avatarId: stored?.avatarId ?? rec!.entry.avatarId,
      bio: stored?.bio,
      stats: stored?.stats,
      winRate: stored?.winRate ?? rec!.entry.winRate,
      roundsPlayed: stored?.roundsPlayed ?? rec!.entry.roundsPlayed,
      online,
      roomCode,
    };
  }

  lookupPlayer(conn: ClientConnection, rawUserId: string): void {
    const clean = rawUserId.trim();
    const resolvedFromAccount = this.accountStore.getPublicProfile(clean);
    const queryUserId = resolvedFromAccount?.userId ?? normalizeUserId(clean);
    const player = queryUserId ? this.toPublicDirectoryEntry(queryUserId) : null;
    conn.send({
      type: 'LOOKUP_RESULT',
      queryUserId: queryUserId || clean.toUpperCase(),
      player,
    });
  }

  getFriendsStatus(conn: ClientConnection, userIds: readonly string[]): void {
    const friends: PublicPlayerDirectoryEntry[] = [];
    for (const raw of userIds.slice(0, 50)) {
      const id = normalizeUserId(raw);
      if (!id) continue;
      const entry = this.toPublicDirectoryEntry(id);
      if (entry) friends.push(entry);
    }
    conn.send({
      type: 'FRIENDS_STATUS',
      friends,
    });
  }

  inviteFriendToRoom(conn: ClientConnection, targetUserId: string, roomCode: string): void {
    const targetId = normalizeUserId(targetUserId);
    const cleanCode = roomCode.trim().toUpperCase();
    const room = this.rooms.get(cleanCode);
    if (!room || room.status !== 'LOBBY') {
      throw new Error('Room mabar tidak tersedia untuk diundang.');
    }

    const membership = this.connToRoom.get(conn.id);
    const senderSeat = membership
      ? room.seats.find((s) => s.seatId === membership.seatId && s.connId === conn.id)
      : undefined;
    const senderUserId = this.userIdByConnId.get(conn.id) ?? senderSeat?.userId;
    if (!senderUserId) {
      throw new Error('Masuk ke akun terlebih dahulu sebelum mengundang teman.');
    }

    const senderRec = this.directoryByUserId.get(senderUserId);
    const targetRec = targetId ? this.directoryByUserId.get(targetId) : undefined;
    if (!targetRec || !targetRec.conn) {
      throw new Error('Teman sedang tidak online di server mabar.');
    }
    if (room.seats.some((s) => !s.isBot && s.userId === targetId)) {
      throw new Error('Teman ini sudah berada di dalam room.');
    }
    if (room.seats.filter((s) => !s.isBot).length >= 4) {
      throw new Error('Room sudah penuh (4/4 pemain).');
    }

    targetRec.conn.send({
      type: 'FRIEND_INVITE',
      fromUserId: senderUserId,
      fromName: senderRec?.entry.displayName ?? senderSeat?.name ?? senderUserId,
      fromAvatarId: senderRec?.entry.avatarId ?? senderSeat?.avatarId,
      roomCode: room.roomCode,
    });
  }

  syncAccount(
    conn: ClientConnection,
    params: Parameters<AccountStore['syncAccount']>[0],
    pushFriendState = false
  ): void {
    this.accountStore.syncAccount(params);
    this.registerProfile(conn, {
      userId: params.userId,
      displayName: params.displayName,
      username: params.username,
      avatarId: params.avatarId,
      winRate: getProfileWinRate(params.stats),
      roundsPlayed: params.stats.roundsPlayed,
    });
    if (pushFriendState) {
      this.sendFriendState(conn, params.userId);
    }
  }

  private buildFriendDirectory(userId: string): {
    friends: ReturnType<AccountStore['getFriendBundle']>['friends'];
    incomingRequests: ReturnType<AccountStore['getFriendBundle']>['incomingRequests'];
    outgoingRequests: ReturnType<AccountStore['getFriendBundle']>['outgoingRequests'];
    friendsDirectory: PublicPlayerDirectoryEntry[];
  } {
    const bundle = this.accountStore.getFriendBundle(userId);
    const seen = new Set<string>();
    const friendsDirectory: PublicPlayerDirectoryEntry[] = [];
    for (const id of [
      ...bundle.friends.map((f) => f.userId),
      ...bundle.incomingRequests.map((r) => r.userId),
      ...bundle.outgoingRequests.map((r) => r.userId),
    ]) {
      if (seen.has(id)) continue;
      seen.add(id);
      const entry = this.toPublicDirectoryEntry(id);
      if (entry) friendsDirectory.push(entry);
    }
    return { ...bundle, friendsDirectory };
  }

  private sendFriendState(
    conn: ClientConnection,
    userId: string,
    notice?: string
  ): void {
    const payload = this.buildFriendDirectory(userId);
    conn.send({
      type: 'FRIEND_STATE',
      userId,
      ...payload,
      notice,
    });
  }

  private pushFriendStateIfOnline(userId: string, notice?: string): void {
    const rec = this.directoryByUserId.get(normalizeUserId(userId));
    if (!rec?.conn) return;
    this.sendFriendState(rec.conn, rec.entry.userId, notice);
  }

  handleGetFriendState(conn: ClientConnection, userId: string): void {
    const norm = normalizeUserId(userId) || this.userIdByConnId.get(conn.id);
    if (!norm) {
      throw new Error('Akun tidak valid.');
    }
    this.sendFriendState(conn, norm);
  }

  handleSendFriendRequest(
    conn: ClientConnection,
    params: {
      fromUserId: string;
      targetIdentifier: string;
      senderSnapshot?: {
        userId: string;
        username: string;
        displayName: string;
        avatarId?: AvatarId;
        bio?: string;
        stats: Parameters<AccountStore['syncAccount']>[0]['stats'];
      };
    }
  ): void {
    if (params.senderSnapshot) {
      this.accountStore.syncAccount({
        ...params.senderSnapshot,
        friends: [],
      });
      this.registerProfile(conn, {
        userId: params.senderSnapshot.userId,
        displayName: params.senderSnapshot.displayName,
        username: params.senderSnapshot.username,
        avatarId: params.senderSnapshot.avatarId,
        winRate: getProfileWinRate(params.senderSnapshot.stats),
        roundsPlayed: params.senderSnapshot.stats.roundsPlayed,
      });
    }

    const result = this.accountStore.sendFriendRequest(
      params.fromUserId,
      params.targetIdentifier,
      this.now()
    );

    if (result.status === 'ACCEPTED') {
      this.sendFriendState(
        conn,
        result.senderUserId,
        `Kalian saling mengirim permintaan! Kini berteman dengan ${result.targetDisplayName}.`
      );
      this.pushFriendStateIfOnline(
        result.targetUserId,
        `Permintaan bertemanmu dikonfirmasi secara otomatis!`
      );
      return;
    }

    this.sendFriendState(
      conn,
      result.senderUserId,
      `Permintaan berteman dikirim ke ${result.targetDisplayName}.`
    );
    const senderName =
      this.directoryByUserId.get(result.senderUserId)?.entry.displayName ??
      result.senderUserId;
    this.pushFriendStateIfOnline(
      result.targetUserId,
      `${senderName} mengirim permintaan berteman!`
    );
  }

  handleRespondFriendRequest(
    conn: ClientConnection,
    params: { userId: string; requesterUserId: string; accept: boolean }
  ): void {
    const res = this.accountStore.respondFriendRequest(
      params.userId,
      params.requesterUserId,
      params.accept,
      this.now()
    );
    const responderName =
      this.directoryByUserId.get(res.userId)?.entry.displayName ?? res.userId;

    this.sendFriendState(
      conn,
      res.userId,
      res.accepted
        ? `Sekarang berteman dengan ${res.requesterDisplayName}!`
        : `Permintaan dari ${res.requesterDisplayName} ditolak.`
    );
    this.pushFriendStateIfOnline(
      res.requesterUserId,
      res.accepted
        ? `${responderName} menerima permintaan bertemanmu!`
        : undefined
    );
  }

  handleCancelFriendRequest(
    conn: ClientConnection,
    params: { userId: string; targetUserId: string }
  ): void {
    const res = this.accountStore.cancelOutgoingFriendRequest(
      params.userId,
      params.targetUserId
    );
    this.sendFriendState(conn, res.userId, 'Permintaan berteman dibatalkan.');
    this.pushFriendStateIfOnline(res.targetUserId);
  }

  handleRemoveFriend(
    conn: ClientConnection,
    params: { userId: string; friendUserId: string }
  ): void {
    const res = this.accountStore.removeFriend(params.userId, params.friendUserId);
    this.sendFriendState(conn, res.userId, 'Teman dihapus dari daftar.');
    this.pushFriendStateIfOnline(res.friendUserId);
  }

  handleAdminListAccounts(
    conn: ClientConnection,
    params: { adminKey: string; requesterUserId?: string; query?: string }
  ): void {
    const onlineUserIds = new Set<string>();
    for (const [uid, rec] of this.directoryByUserId.entries()) {
      if (rec.conn !== null) onlineUserIds.add(uid);
    }
    const requester = params.requesterUserId || this.userIdByConnId.get(conn.id);
    const res = this.accountStore.adminListAccounts({
      adminKey: params.adminKey,
      requesterUserId: requester,
      query: params.query,
      onlineUserIds,
    });
    conn.send({
      type: 'ADMIN_ACCOUNTS_RESULT',
      ...res,
    });
  }

  handleAdminResetPin(
    conn: ClientConnection,
    params: {
      adminKey: string;
      requesterUserId?: string;
      targetIdentifier: string;
      newPin?: string;
    }
  ): void {
    const requester = params.requesterUserId || this.userIdByConnId.get(conn.id);
    const res = this.accountStore.adminResetAccountPin({
      adminKey: params.adminKey,
      requesterUserId: requester,
      targetIdentifier: params.targetIdentifier,
      newPin: params.newPin,
    });
    conn.send({
      type: 'ADMIN_PIN_RESET_RESULT',
      ...res,
    });
  }

  checkRecoveryQuestion(conn: ClientConnection, identifier: string): void {
    const info = this.accountStore.checkRecoveryQuestion(identifier);
    conn.send({
      type: 'RECOVERY_QUESTION_RESULT',
      identifier: identifier.trim(),
      ...info,
    });
  }

  recoverAccount(
    conn: ClientConnection,
    params: {
      identifier: string;
      method: 'PIN' | 'RECOVERY';
      secret: string;
      newPin?: string;
    }
  ): void {
    const profile = this.accountStore.recoverAccount(params);
    this.registerProfile(conn, {
      userId: profile.userId,
      displayName: profile.displayName,
      username: profile.username,
      avatarId: profile.avatarId,
      winRate: getProfileWinRate(profile.stats),
      roundsPlayed: profile.stats.roundsPlayed,
    });
    conn.send({
      type: 'ACCOUNT_RECOVERED',
      profile,
      resetPinApplied: params.method === 'RECOVERY' && params.newPin !== undefined,
    });
  }

  getLeaderboard(
    conn: ClientConnection,
    params: {
      period: LeaderboardPeriod;
      viewerUserId?: string;
      syncSnapshot?: Parameters<AccountStore['syncAccount']>[0];
    }
  ): void {
    if (params.syncSnapshot) {
      this.syncAccount(conn, params.syncSnapshot);
    }
    const viewerUserId = params.viewerUserId ?? this.userIdByConnId.get(conn.id);
    const leaderboard = this.accountStore.getLeaderboard(
      params.period,
      viewerUserId,
      this.now()
    );
    conn.send({
      type: 'LEADERBOARD_RESULT',
      leaderboard,
    });
  }

  setRoomBotMode(connId: string, botMode: RoomBotMode): void {
    const { room, seat } = this.requireMembership(connId);
    if (room.hostSeatId !== seat.seatId) {
      throw new Error('Hanya Host yang dapat mengganti squad bot.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Pengaturan bot hanya bisa diubah saat di Lobby.');
    }
    room.botMode = botMode === 'TONGKRONGAN' ? 'TONGKRONGAN' : 'STANDARD';
    this.applyBotPersonasToRoomSeats(room);
    room.lastActivityAt = this.now();
    this.broadcastRoomState(room);
  }

  swapSpectatorSeat(
    connId: string,
    spectatorId: string,
    targetSeatId?: 'p1' | 'p2' | 'p3' | 'p4'
  ): void {
    const { room, seat } = this.requireMembership(connId);
    if (room.hostSeatId !== seat.seatId) {
      throw new Error('Hanya Host yang bisa mengatur pertukaran kursi.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Pertukaran manual hanya bisa dilakukan di Lobby. Gunakan Kalah Gantian setelah match.');
    }
    const specIdx = room.spectators.findIndex((sp) => sp.spectatorId === spectatorId);
    if (specIdx < 0) {
      throw new Error('Penonton tidak ditemukan di room.');
    }
    const targetSeat = targetSeatId
      ? room.seats.find((s) => s.seatId === targetSeatId)
      : room.seats.find((s) => s.isBot) ?? room.seats.find((s) => s.seatId !== room.hostSeatId);
    if (!targetSeat) {
      throw new Error('Kursi tujuan tidak ditemukan.');
    }

    const spec = room.spectators[specIdx]!;
    room.spectators.splice(specIdx, 1);

    // Move previous human occupant (if any) into spectator bench
    if (!targetSeat.isBot && targetSeat.sessionToken) {
      const displacedSpecId = `spec-${room.nextSpectatorNum++}`;
      const displaced: InternalSpectator = {
        spectatorId: displacedSpecId,
        name: targetSeat.name,
        avatarId: targetSeat.avatarId,
        userId: targetSeat.userId,
        username: targetSeat.userId ? this.directoryByUserId.get(targetSeat.userId)?.entry.username : undefined,
        sessionToken: targetSeat.sessionToken,
        connId: targetSeat.connId,
        voiceMode: targetSeat.voiceMode,
        isSpeaking: false,
        lastEmoteAt: 0,
      };
      room.spectators.push(displaced);
      if (targetSeat.connId) {
        const prevConnEntry = this.connToRoom.get(targetSeat.connId);
        if (prevConnEntry) {
          this.connToRoom.set(targetSeat.connId, {
            roomCode: room.roomCode,
            seatId: null,
            spectatorId: displacedSpecId,
            conn: prevConnEntry.conn,
          });
          prevConnEntry.conn.send({
            type: 'SESSION_JOINED',
            credentials: {
              roomCode: room.roomCode,
              seatId: 'p1',
              spectatorId: displacedSpecId,
              isSpectator: true,
              sessionToken: displaced.sessionToken,
            },
            room: this.buildSnapshot(room, 'p1', displacedSpecId),
          });
        }
      }
      if (room.hostSeatId === targetSeat.seatId) {
        room.hostSeatId = 'p1';
      }
    }

    targetSeat.isBot = false;
    targetSeat.botPersonaId = undefined;
    targetSeat.aiControlled = false;
    targetSeat.aiTakeoverReason = null;
    targetSeat.inBackground = false;
    targetSeat.name = spec.name;
    targetSeat.avatarId = spec.avatarId;
    targetSeat.userId = spec.userId;
    targetSeat.sessionToken = spec.sessionToken;
    targetSeat.connId = spec.connId;
    targetSeat.voiceMode = spec.voiceMode;
    targetSeat.isSpeaking = false;

    if (spec.connId) {
      const specConnEntry = this.connToRoom.get(spec.connId);
      if (specConnEntry) {
        this.connToRoom.set(spec.connId, {
          roomCode: room.roomCode,
          seatId: targetSeat.seatId,
          spectatorId: null,
          conn: specConnEntry.conn,
        });
        specConnEntry.conn.send({
          type: 'SESSION_JOINED',
          credentials: {
            roomCode: room.roomCode,
            seatId: targetSeat.seatId,
            sessionToken: spec.sessionToken,
          },
          room: this.buildSnapshot(room, targetSeat.seatId, null),
        });
      }
    }

    room.lastActivityAt = this.now();
    this.broadcastRoomState(room);
  }

  rotateLoserAndStartMatch(connId: string): void {
    const { room, seat } = this.requireActiveGame(connId);
    const hostSeat = room.seats.find((s) => s.seatId === room.hostSeatId);
    const hostUnavailable =
      !hostSeat || hostSeat.connId === null || hostSeat.aiControlled || hostSeat.isBot;
    if (room.hostSeatId !== seat.seatId && !hostUnavailable) {
      throw new Error('Menunggu Host untuk memulai match baru.');
    }
    if (room.gameState?.phase !== 'ROUND_OVER') {
      throw new Error('Match saat ini belum selesai ronde.');
    }

    let note: string | null = null;
    if (room.spectators.length > 0 && room.gameState) {
      // Find lowest-ranked (highest score) human seat to swap with first spectator in queue
      const humanSeats = room.seats.filter((s) => !s.isBot);
      const rankedHumans = [...humanSeats].sort((a, b) => {
        const pa = room.gameState!.players.find((p) => p.id === a.seatId);
        const pb = room.gameState!.players.find((p) => p.id === b.seatId);
        const diff = (pb?.totalScore ?? 0) - (pa?.totalScore ?? 0);
        if (diff !== 0) return diff;
        if (Boolean(pb?.isBute) !== Boolean(pa?.isBute)) return pb?.isBute ? 1 : -1;
        return b.seatIndex - a.seatIndex;
      });
      const loserSeat = rankedHumans[0];
      const nextSpec = room.spectators.shift();

      if (loserSeat && nextSpec && loserSeat.sessionToken) {
        const outName = loserSeat.name;
        const inName = nextSpec.name;
        const newSpecId = `spec-${room.nextSpectatorNum++}`;
        const displaced: InternalSpectator = {
          spectatorId: newSpecId,
          name: loserSeat.name,
          avatarId: loserSeat.avatarId,
          userId: loserSeat.userId,
          username: loserSeat.userId ? this.directoryByUserId.get(loserSeat.userId)?.entry.username : undefined,
          sessionToken: loserSeat.sessionToken,
          connId: loserSeat.connId,
          voiceMode: loserSeat.voiceMode,
          isSpeaking: false,
          lastEmoteAt: 0,
        };
        room.spectators.push(displaced);

        if (loserSeat.connId) {
          const loserConnEntry = this.connToRoom.get(loserSeat.connId);
          if (loserConnEntry) {
            this.connToRoom.set(loserSeat.connId, {
              roomCode: room.roomCode,
              seatId: null,
              spectatorId: newSpecId,
              conn: loserConnEntry.conn,
            });
            loserConnEntry.conn.send({
              type: 'SESSION_JOINED',
              credentials: {
                roomCode: room.roomCode,
                seatId: 'p1',
                spectatorId: newSpecId,
                isSpectator: true,
                inGame: true,
                sessionToken: displaced.sessionToken,
              },
              room: this.buildSnapshot(room, 'p1', newSpecId),
            });
          }
        }

        loserSeat.isBot = false;
        loserSeat.botPersonaId = undefined;
        loserSeat.aiControlled = false;
        loserSeat.aiTakeoverReason = null;
        loserSeat.inBackground = false;
        loserSeat.name = nextSpec.name;
        loserSeat.avatarId = nextSpec.avatarId;
        loserSeat.userId = nextSpec.userId;
        loserSeat.sessionToken = nextSpec.sessionToken;
        loserSeat.connId = nextSpec.connId;
        loserSeat.voiceMode = nextSpec.voiceMode;
        loserSeat.isSpeaking = false;

        if (nextSpec.connId) {
          const inConnEntry = this.connToRoom.get(nextSpec.connId);
          if (inConnEntry) {
            this.connToRoom.set(nextSpec.connId, {
              roomCode: room.roomCode,
              seatId: loserSeat.seatId,
              spectatorId: null,
              conn: inConnEntry.conn,
            });
            inConnEntry.conn.send({
              type: 'SESSION_JOINED',
              credentials: {
                roomCode: room.roomCode,
                seatId: loserSeat.seatId,
                inGame: true,
                sessionToken: nextSpec.sessionToken,
              },
              room: this.buildSnapshot(room, loserSeat.seatId, null),
            });
          }
        }

        // Host stays with an active seated human so table controls keep flowing
        if (room.hostSeatId === loserSeat.seatId && !loserSeat.connId) {
          const fallbackHost = room.seats.find((s) => !s.isBot && s.connId !== null);
          if (fallbackHost) room.hostSeatId = fallbackHost.seatId;
        }

        room.rotationCount += 1;
        note = `Kalah Gantian #${room.rotationCount}: ${outName} istirahat → ${inName} turun ke kursi ${loserSeat.seatIndex + 1}!`;
        room.lastRotationNote = note;
      }
    }

    room.gameState = this.buildRoomMatchState(room, note ?? undefined);
    room.turnStartedAt = this.now();
    room.lastActivityAt = room.turnStartedAt;

    this.broadcastRoomState(room);
    this.scheduleBots(room, this.openingDealGraceMs);
  }

  startMatch(connId: string): void {
    const { room, seat } = this.requireMembership(connId);
    if (room.hostSeatId !== seat.seatId) {
      throw new Error('Hanya Host yang bisa memulai permainan.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Permainan sudah berjalan.');
    }

    this.applyBotPersonasToRoomSeats(room);
    room.status = 'IN_GAME';
    room.gameState = this.buildRoomMatchState(room);
    room.turnStartedAt = this.now();
    room.lastActivityAt = room.turnStartedAt;

    this.broadcastRoomState(room);
    this.scheduleBots(room, this.openingDealGraceMs);
  }

  handleOpenRun(connId: string, cardIds: string[], startVal?: number): void {
    const { room, seat } = this.requireActiveGame(connId);
    this.clearHumanAiTakeover(room, seat);
    const nextState = submitOpeningRun(room.gameState!, seat.seatId, cardIds, startVal);
    this.commitGameState(room, nextState);
  }

  handleDeclareBute(connId: string): void {
    const { room, seat } = this.requireActiveGame(connId);
    this.clearHumanAiTakeover(room, seat);
    const nextState = declareBute(room.gameState!, seat.seatId);
    this.commitGameState(room, nextState);
  }

  handleTurnAction(connId: string, action: TurnAction): void {
    const { room, seat } = this.requireActiveGame(connId);
    this.clearHumanAiTakeover(room, seat);
    const nextState = applyTurnAction(room.gameState!, seat.seatId, action);
    this.commitGameState(room, nextState);
  }

  handleNextRound(connId: string): void {
    const { room, seat } = this.requireActiveGame(connId);
    const hostSeat = room.seats.find((s) => s.seatId === room.hostSeatId);
    const hostUnavailable =
      !hostSeat || hostSeat.connId === null || hostSeat.aiControlled || hostSeat.isBot;
    if (room.hostSeatId !== seat.seatId && !hostUnavailable) {
      throw new Error('Menunggu Host untuk melanjutkan ronde berikutnya.');
    }
    this.clearHumanAiTakeover(room, seat);
    const nextState = startNextRound(room.gameState!);
    this.commitGameState(room, nextState, this.openingDealGraceMs);
  }

  handleSendEmote(connId: string, emoteId: EmoteId): void {
    const { room, seat, spectator, participantId, participantName, isSpectator } =
      this.requireParticipant(connId);
    const emote = getTableEmote(emoteId);
    if (!emote) {
      throw new Error('Emote tidak dikenal.');
    }

    const actor = seat ?? spectator!;
    const nowMs = this.now();
    if (nowMs - actor.lastEmoteAt < 500) {
      return; // Lightweight anti-spam guard
    }
    actor.lastEmoteAt = nowMs;
    room.lastActivityAt = nowMs;

    this.broadcastMessage(room, {
      type: 'EMOTE_BROADCAST',
      seatId: participantId,
      playerName: participantName,
      isSpectator,
      emoteId: emote.id,
      timestamp: nowMs,
    });
  }

  handleSendChat(connId: string, rawText: string): void {
    const { room, seat, spectator, participantId, participantName, isSpectator } =
      this.requireParticipant(connId);
    const cleaned = String(rawText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!cleaned) return;

    const actor = seat ?? spectator!;
    const nowMs = this.now();
    if (nowMs - actor.lastEmoteAt < 450) {
      return;
    }
    actor.lastEmoteAt = nowMs;
    room.lastActivityAt = nowMs;

    this.broadcastMessage(room, {
      type: 'CHAT_BROADCAST',
      senderId: participantId,
      senderName: participantName,
      isSpectator,
      text: cleaned,
      timestamp: nowMs,
    });
  }

  handleThrowTomato(connId: string, targetSeatId: 'p1' | 'p2' | 'p3' | 'p4'): void {
    const { room, seat, spectator, participantId, participantName } =
      this.requireParticipant(connId);
    const targetSeat = room.seats.find((s) => s.seatId === targetSeatId);
    if (!targetSeat) {
      throw new Error('Target pemain tidak ditemukan di room.');
    }
    if (seat && targetSeat.seatId === seat.seatId) {
      return;
    }

    const actor = seat ?? spectator!;
    const nowMs = this.now();
    if (nowMs - actor.lastEmoteAt < 800) {
      return; // Lightweight anti-spam guard
    }
    actor.lastEmoteAt = nowMs;
    room.lastActivityAt = nowMs;

    const targetStats = this.getOrInitNightStat(room, targetSeat);
    targetStats.tomatoesReceived += 1;

    this.broadcastMessage(room, {
      type: 'TOMATO_THROWN',
      fromSeatId: participantId,
      targetSeatId: targetSeat.seatId,
      fromName: participantName,
      targetName: targetSeat.name,
      timestamp: nowMs,
    });
  }

  handleVoiceState(connId: string, voiceMode: MicMode, isSpeaking: boolean): void {
    const { room, seat, spectator } = this.requireParticipant(connId);
    const safeMode: MicMode =
      voiceMode === 'OPEN_MIC' || voiceMode === 'PTT' ? voiceMode : 'OFF';
    const target = seat ?? spectator!;
    target.voiceMode = safeMode;
    target.isSpeaking = safeMode === 'OFF' ? false : Boolean(isSpeaking);
    room.lastActivityAt = this.now();
    this.broadcastRoomState(room);
  }

  handleRtcSignal(
    connId: string,
    toSeatId: string,
    signal: RtcSignalPayload
  ): void {
    const { room, participantId } = this.requireParticipant(connId);
    if (toSeatId === participantId) return;

    const targetSeat = room.seats.find((s) => s.seatId === toSeatId && !s.isBot);
    const targetSpec = !targetSeat
      ? room.spectators.find((sp) => sp.spectatorId === toSeatId)
      : undefined;
    const targetConnId = targetSeat?.connId ?? targetSpec?.connId;
    if (!targetConnId) {
      return;
    }

    room.lastActivityAt = this.now();
    this.connToRoom.get(targetConnId)?.conn.send({
      type: 'RTC_SIGNAL',
      fromSeatId: participantId,
      signal,
    });
  }

  /**
   * Automatically removes rooms whose players all left/disconnected past grace TTL
   * or whose activity has been idle longer than `idleTtlMs` (default 15 minutes).
   */
  sweepExpiredRooms(): number {
    const nowMs = this.now();
    let purged = 0;

    for (const room of this.rooms.values()) {
      const idleExpired = nowMs - room.lastActivityAt >= this.idleTtlMs;
      const emptyExpired =
        room.allDisconnectedAt !== null &&
        nowMs - room.allDisconnectedAt >= this.emptyGraceMs;

      if (idleExpired || emptyExpired) {
        const reason = idleExpired
          ? 'Room ditutup otomatis karena tidak ada aktivitas lebih dari 15 menit.'
          : 'Room ditutup karena semua pemain telah keluar.';
        this.destroyRoom(room, reason);
        purged++;
      }
    }

    return purged;
  }

  disposeAll(): void {
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
    this.connToRoom.clear();
  }

  private commitGameState(
    room: InternalRoom,
    nextState: GameState,
    extraOpeningDelayMs = 0
  ): void {
    const prevPhase = room.gameState?.phase;
    const prevRedeal = room.gameState?.redealCount ?? 0;
    const prevTurnIdx = room.gameState?.currentTurnIndex ?? -1;
    const prevLogCount = room.gameState?.logs.length ?? 0;
    const nowMs = this.now();

    room.gameState = nextState;
    room.lastActivityAt = nowMs;

    if (
      prevPhase !== nextState.phase ||
      prevTurnIdx !== nextState.currentTurnIndex ||
      nextState.redealCount > prevRedeal
    ) {
      room.turnStartedAt = nowMs;
    }

    // Track "Nyolok / Nempel" layoffs for Night Recap ("Aib Tongkrongan")
    const newLogs = nextState.logs.slice(prevLogCount);
    for (const log of newLogs) {
      if (log.type === 'layoff') {
        const seat = room.seats.find((s) => s.seatId === log.playerId);
        if (seat) {
          this.getOrInitNightStat(room, seat).layoffsCount += 1;
        }
      }
    }

    if (
      prevPhase !== 'ROUND_OVER' &&
      nextState.phase === 'ROUND_OVER' &&
      nextState.lastRoundSummary
    ) {
      const summary = nextState.lastRoundSummary;
      room.nightRoundsCompleted += 1;
      const highestNewTotal = Math.max(...summary.scores.map((sc) => sc.newTotal));

      for (const seat of room.seats) {
        const scoreEntry = summary.scores.find((s) => s.playerId === seat.seatId);
        if (scoreEntry) {
          const st = this.getOrInitNightStat(room, seat);
          st.roundsPlayed += 1;
          st.totalNetDelta += scoreEntry.delta;
          if (summary.winnerId === seat.seatId) st.wins += 1;
          if (scoreEntry.reason === 'BUTE') st.buteCount += 1;
          if (summary.newlyCrownedRt?.playerId === seat.seatId) st.rtCount += 1;
          if (scoreEntry.newTotal === highestNewTotal && highestNewTotal > 0) st.bottomCount += 1;
        }

        if (seat.isBot || !seat.userId) continue;
        if (!scoreEntry) continue;
        const updatedAcc = this.accountStore.recordOnlineRoundOutcome({
          userId: seat.userId,
          reason: scoreEntry.reason,
          crownedRt: summary.newlyCrownedRt?.playerId === seat.seatId,
          delta: scoreEntry.delta,
          nowMs,
        });
        if (updatedAcc) {
          const existingDir = this.directoryByUserId.get(updatedAcc.userId);
          this.directoryByUserId.set(updatedAcc.userId, {
            entry: {
              userId: updatedAcc.userId,
              displayName: updatedAcc.displayName,
              username: updatedAcc.username,
              avatarId: updatedAcc.avatarId,
              winRate: getProfileWinRate(updatedAcc.stats),
              roundsPlayed: updatedAcc.stats.roundsPlayed,
            },
            conn: existingDir?.conn ?? null,
            lastSeenAt: updatedAcc.updatedAt,
          });
        }
      }
    }

    const shouldDelayForDeal =
      extraOpeningDelayMs > 0 ||
      nextState.redealCount > prevRedeal ||
      (prevPhase !== 'OPENING' && nextState.phase === 'OPENING');

    this.broadcastRoomState(room);
    this.scheduleBots(room, shouldDelayForDeal ? this.openingDealGraceMs : 0);
  }

  private isSeatAiActive(room: InternalRoom, seatId: string): boolean {
    const seat = room.seats.find((s) => s.seatId === seatId);
    return Boolean(seat && (seat.isBot || seat.aiControlled));
  }

  private clearHumanAiTakeover(room: InternalRoom, seat: InternalSeat): void {
    if (seat.isBot) return;
    seat.inBackground = false;
    seat.aiControlled = false;
    seat.aiTakeoverReason = null;
    this.clearSeatTakeoverTimer(room, seat.seatId);
  }

  private clearSeatTakeoverTimer(room: InternalRoom, seatId: string): void {
    const existing = room.seatTakeoverTimers.get(seatId);
    if (existing !== undefined) {
      clearTimeout(existing);
      room.seatTakeoverTimers.delete(seatId);
    }
  }

  private scheduleSeatTakeover(
    room: InternalRoom,
    seat: InternalSeat,
    reason: 'OFFLINE' | 'AFK',
    delayMs: number
  ): void {
    this.clearSeatTakeoverTimer(room, seat.seatId);
    if (this.disableTimers || room.status !== 'IN_GAME' || seat.isBot || seat.aiControlled) {
      return;
    }

    const timer = setTimeout(() => {
      room.seatTakeoverTimers.delete(seat.seatId);
      if (!this.rooms.has(room.roomCode) || room.status !== 'IN_GAME') return;
      if (seat.isBot || seat.aiControlled) return;
      if (reason === 'OFFLINE' && seat.connId !== null) return;
      if (reason === 'AFK' && !seat.inBackground) return;
      this.activateSeatAi(room, seat, reason);
    }, Math.max(0, delayMs));

    room.seatTakeoverTimers.set(seat.seatId, timer);
  }

  private activateSeatAi(
    room: InternalRoom,
    seat: InternalSeat,
    reason: 'OFFLINE' | 'AFK'
  ): void {
    if (seat.isBot || seat.aiControlled || room.status !== 'IN_GAME') return;
    seat.aiControlled = true;
    seat.aiTakeoverReason = reason;
    this.clearSeatTakeoverTimer(room, seat.seatId);
    this.broadcastRoomState(room);
    this.scheduleBots(room);
  }

  private scheduleBots(room: InternalRoom, initialDelayOffsetMs = 0): void {
    this.clearRoomTimers(room);
    if (this.disableTimers || !room.gameState) return;

    const state = room.gameState;

    if (state.phase === 'OPENING') {
      const unresolvedAi = state.players.filter(
        (p) => !p.hasOpened && !p.isBute && this.isSeatAiActive(room, p.id)
      );
      const unresolvedHumans = state.players.filter(
        (p) => !p.hasOpened && !p.isBute && !this.isSeatAiActive(room, p.id)
      );

      if (unresolvedAi.length > 0) {
        const shuffled = [...unresolvedAi].sort(() => Math.random() - 0.5);
        const scale = room.botSpeedMs / 900;
        let cumulativeDelay = initialDelayOffsetMs;

        shuffled.forEach((botPlayer, idx) => {
          const pace = BOT_PACE_WEIGHT[botPlayer.id] ?? 1;
          const baseGap = idx === 0 ? 900 : 850;
          const jitter = 0.8 + Math.random() * 0.4;
          cumulativeDelay += Math.max(200, Math.round(baseGap * pace * jitter * scale));

          const timer = setTimeout(() => {
            if (!this.rooms.has(room.roomCode) || !room.gameState) return;
            if (room.gameState.phase !== 'OPENING') return;
            const liveBot = room.gameState.players.find((p) => p.id === botPlayer.id);
            if (!liveBot || liveBot.hasOpened || liveBot.isBute) return;
            if (!this.isSeatAiActive(room, liveBot.id)) return;

            try {
              const decision = chooseBotOpeningMove(
                liveBot.hand,
                room.gameState.soloDifficulty ?? 'MEDIUM',
                liveBot.botPersonaId
              );
              const updated =
                decision.type === 'BUTE'
                  ? declareBute(room.gameState, liveBot.id)
                  : submitOpeningRun(
                      room.gameState,
                      liveBot.id,
                      decision.cardIds,
                      decision.startVal
                    );
              this.commitGameState(room, updated);
            } catch {
              // Keep state valid even on edge race
            }
          }, cumulativeDelay);

          room.timers.push(timer);
        });
      }

      if (unresolvedHumans.length > 0 && this.openingAfkTimeoutMs > 0) {
        const expectedRound = state.roundNumber;
        const expectedRedeal = state.redealCount;
        const scheduleOpeningWatchdog = (delayMs: number) => {
          const watchdog = setTimeout(() => {
            if (!this.rooms.has(room.roomCode) || !room.gameState) return;
            if (
              room.gameState.phase !== 'OPENING' ||
              room.gameState.roundNumber !== expectedRound ||
              room.gameState.redealCount !== expectedRedeal
            ) {
              return;
            }

            const nowMs = this.now();
            let anyChanged = false;
            let earliestRemainingMs = Number.POSITIVE_INFINITY;

            for (const p of room.gameState.players) {
              if (p.hasOpened || p.isBute) continue;
              const seat = room.seats.find((s) => s.seatId === p.id);
              if (!seat || seat.isBot || seat.aiControlled) continue;

              const activeRecent =
                seat.connId !== null &&
                !seat.inBackground &&
                typeof seat.lastActivityAt === 'number' &&
                nowMs - seat.lastActivityAt < this.openingAfkTimeoutMs;

              if (activeRecent) {
                const rem = Math.max(500, this.openingAfkTimeoutMs - (nowMs - seat.lastActivityAt!));
                if (rem < earliestRemainingMs) earliestRemainingMs = rem;
                continue;
              }

              seat.aiControlled = true;
              seat.aiTakeoverReason = seat.connId === null ? 'OFFLINE' : 'AFK';
              this.clearSeatTakeoverTimer(room, seat.seatId);
              anyChanged = true;
            }
            if (anyChanged) {
              this.broadcastRoomState(room);
              this.scheduleBots(room);
            } else if (Number.isFinite(earliestRemainingMs)) {
              scheduleOpeningWatchdog(earliestRemainingMs);
            }
          }, delayMs);

          room.timers.push(watchdog);
        };

        scheduleOpeningWatchdog(initialDelayOffsetMs + this.openingAfkTimeoutMs);
      }
      return;
    }

    if (state.phase === 'PLAYING') {
      const active = state.players[state.currentTurnIndex];
      if (!active) return;

      if (this.isSeatAiActive(room, active.id)) {
        const pace = BOT_PACE_WEIGHT[active.id] ?? 1;
        const delayMs = Math.max(250, Math.round(room.botSpeedMs * pace));

        const timer = setTimeout(() => {
          if (!this.rooms.has(room.roomCode) || !room.gameState) return;
          if (room.gameState.phase !== 'PLAYING') return;
          const turnPlayer = room.gameState.players[room.gameState.currentTurnIndex];
          if (!turnPlayer || !this.isSeatAiActive(room, turnPlayer.id)) return;

          try {
            const action = chooseBotTurnAction(
              room.gameState,
              turnPlayer.id,
              room.gameState.soloDifficulty ?? 'MEDIUM',
              turnPlayer.botPersonaId
            );
            const updated = applyTurnAction(room.gameState, turnPlayer.id, action);
            this.commitGameState(room, updated);
          } catch {
            // Ignore edge race
          }
        }, delayMs);

        room.timers.push(timer);
        return;
      }

      // AFK turn watchdog for idle connected humans (extends automatically while interacting)
      if (this.turnAfkTimeoutMs > 0) {
        const expectedRound = state.roundNumber;
        const expectedMoves = state.moveCount;
        const expectedSeatId = active.id;
        const scheduleTurnWatchdog = (delayMs: number) => {
          const watchdog = setTimeout(() => {
            if (!this.rooms.has(room.roomCode) || !room.gameState) return;
            if (
              room.gameState.phase !== 'PLAYING' ||
              room.gameState.roundNumber !== expectedRound ||
              room.gameState.moveCount !== expectedMoves
            ) {
              return;
            }
            const current = room.gameState.players[room.gameState.currentTurnIndex];
            if (!current || current.id !== expectedSeatId) return;
            const seat = room.seats.find((s) => s.seatId === expectedSeatId);
            if (!seat || seat.isBot || seat.aiControlled) return;

            const nowMs = this.now();
            if (
              seat.connId !== null &&
              !seat.inBackground &&
              typeof seat.lastActivityAt === 'number' &&
              nowMs - seat.lastActivityAt < this.turnAfkTimeoutMs
            ) {
              const rem = Math.max(500, this.turnAfkTimeoutMs - (nowMs - seat.lastActivityAt));
              scheduleTurnWatchdog(rem);
              return;
            }

            this.activateSeatAi(room, seat, seat.connId === null ? 'OFFLINE' : 'AFK');
          }, delayMs);

          room.timers.push(watchdog);
        };

        scheduleTurnWatchdog(this.turnAfkTimeoutMs);
      }
    }
  }

  private detachConnection(connId: string, isExplicitLeave: boolean): void {
    const entry = this.connToRoom.get(connId);
    if (!entry) return;
    this.connToRoom.delete(connId);

    const room = this.rooms.get(entry.roomCode);
    if (!room) return;

    if (entry.spectatorId) {
      const specIdx = room.spectators.findIndex((sp) => sp.spectatorId === entry.spectatorId);
      if (specIdx >= 0) {
        const spec = room.spectators[specIdx]!;
        if (spec.connId === connId) {
          spec.connId = null;
          spec.voiceMode = 'OFF';
          spec.isSpeaking = false;
        }
        if (isExplicitLeave) {
          room.spectators.splice(specIdx, 1);
        }
      }
      const connectedHumans = room.seats.filter((s) => !s.isBot && s.connId !== null);
      const connectedSpecs = room.spectators.filter((sp) => sp.connId !== null);
      if (connectedHumans.length === 0 && connectedSpecs.length === 0) {
        room.allDisconnectedAt = this.now();
      }
      this.broadcastRoomState(room);
      return;
    }

    const seat = room.seats.find((s) => s.seatId === entry.seatId);
    if (!seat || seat.connId !== connId) return;

    seat.connId = null;
    seat.inBackground = false;
    seat.voiceMode = 'OFF';
    seat.isSpeaking = false;

    if (isExplicitLeave) {
      this.clearSeatTakeoverTimer(room, seat.seatId);
      seat.aiControlled = false;
      seat.aiTakeoverReason = null;
      if (room.status === 'LOBBY') {
        seat.isBot = true;
        seat.userId = undefined;
        seat.sessionToken = null;
        this.applyBotPersonasToRoomSeats(room);
      } else {
        // Explicit leave mid-game hands seat over to server Bot AI so match continues
        seat.isBot = true;
        seat.userId = undefined;
        seat.sessionToken = null;
        if (room.gameState) {
          room.gameState = {
            ...room.gameState,
            players: room.gameState.players.map((p) =>
              p.id === seat.seatId ? { ...p, isBot: true } : p
            ),
          };
        }
      }

      if (room.hostSeatId === seat.seatId) {
        const nextHost =
          room.seats.find((s) => !s.isBot && s.connId !== null) ??
          room.seats.find((s) => !s.isBot);
        if (nextHost) {
          room.hostSeatId = nextHost.seatId;
        }
      }
    } else if (room.status === 'IN_GAME' && !seat.isBot) {
      // Unexpected disconnect / mobile background kill: keep seat reserved for reconnect and let AI take over shortly
      this.scheduleSeatTakeover(room, seat, 'OFFLINE', this.disconnectBotGraceMs);
    }

    const connectedHumans = room.seats.filter((s) => !s.isBot && s.connId !== null);
    const connectedSpecs = room.spectators.filter((sp) => sp.connId !== null);
    if (connectedHumans.length === 0 && connectedSpecs.length === 0) {
      const remainingHumans = room.seats.filter((s) => !s.isBot);
      if (remainingHumans.length === 0 || (isExplicitLeave && room.status === 'LOBBY')) {
        this.destroyRoom(room, 'Semua pemain meninggalkan room.');
        return;
      }
      room.allDisconnectedAt = this.now();
    } else if (connectedHumans.length === 0 && isExplicitLeave && room.status === 'LOBBY') {
      this.destroyRoom(room, 'Semua pemain meninggalkan room.');
      return;
    } else if (isExplicitLeave && room.status === 'IN_GAME') {
      this.scheduleBots(room);
    }

    this.broadcastRoomState(room);
  }

  private destroyRoom(room: InternalRoom, reason: string): void {
    this.clearRoomTimers(room);
    for (const timer of room.seatTakeoverTimers.values()) {
      clearTimeout(timer);
    }
    room.seatTakeoverTimers.clear();
    for (const seat of room.seats) {
      if (seat.connId) {
        const connEntry = this.connToRoom.get(seat.connId);
        if (connEntry) {
          connEntry.conn.send({ type: 'ROOM_CLOSED', reason });
          this.connToRoom.delete(seat.connId);
        }
      }
    }
    for (const spec of room.spectators) {
      if (spec.connId) {
        const connEntry = this.connToRoom.get(spec.connId);
        if (connEntry) {
          connEntry.conn.send({ type: 'ROOM_CLOSED', reason });
          this.connToRoom.delete(spec.connId);
        }
      }
    }
    this.rooms.delete(room.roomCode);
  }

  private clearRoomTimers(room: InternalRoom): void {
    for (const t of room.timers) {
      clearTimeout(t);
    }
    room.timers = [];
  }

  private broadcastMessage(room: InternalRoom, msg: ServerWsMessage, skipConnId?: string): void {
    for (const seat of room.seats) {
      if (!seat.connId || seat.connId === skipConnId) continue;
      this.connToRoom.get(seat.connId)?.conn.send(msg);
    }
    for (const spec of room.spectators) {
      if (!spec.connId || spec.connId === skipConnId) continue;
      this.connToRoom.get(spec.connId)?.conn.send(msg);
    }
  }

  private broadcastRoomState(room: InternalRoom, skipConnId?: string): void {
    for (const seat of room.seats) {
      if (!seat.connId || seat.connId === skipConnId) continue;
      const entry = this.connToRoom.get(seat.connId);
      if (!entry) continue;
      entry.conn.send({
        type: 'ROOM_STATE',
        room: this.buildSnapshot(room, seat.seatId, null),
      });
    }
    for (const spec of room.spectators) {
      if (!spec.connId || spec.connId === skipConnId) continue;
      const entry = this.connToRoom.get(spec.connId);
      if (!entry) continue;
      entry.conn.send({
        type: 'ROOM_STATE',
        room: this.buildSnapshot(room, 'p1', spec.spectatorId),
      });
    }
  }

  private buildSnapshot(
    room: InternalRoom,
    viewerSeatId: 'p1' | 'p2' | 'p3' | 'p4',
    viewerSpectatorId: string | null = null
  ): OnlineRoomSnapshot {
    const isSpectator = Boolean(viewerSpectatorId);
    const seats: OnlineSeatSummary[] = room.seats.map((s) => {
      const dirEntry = s.userId ? this.directoryByUserId.get(s.userId)?.entry : undefined;
      const acctEntry = s.userId ? this.accountStore.getPublicProfile(s.userId) : null;
      return {
        seatId: s.seatId,
        seatIndex: s.seatIndex,
        name: s.name,
        avatarId: s.avatarId,
        userId: s.isBot ? undefined : s.userId,
        username: s.isBot ? undefined : (acctEntry?.username ?? dirEntry?.username),
        botPersonaId: s.isBot ? s.botPersonaId : undefined,
        isHost: room.hostSeatId === s.seatId,
        isBot: s.isBot,
        connected: s.isBot ? true : s.connId !== null,
        status: s.isBot
          ? 'EMPTY_BOT'
          : s.connId !== null
            ? 'HUMAN_ONLINE'
            : 'HUMAN_OFFLINE',
        aiControlled: s.aiControlled,
        aiTakeoverReason: s.aiTakeoverReason,
        voiceMode: s.voiceMode,
        isSpeaking: s.isSpeaking,
      };
    });

    const spectators: OnlineSpectatorSummary[] = room.spectators.map((sp) => ({
      spectatorId: sp.spectatorId,
      name: sp.name,
      avatarId: sp.avatarId,
      userId: sp.userId,
      username: sp.username,
      connected: sp.connId !== null,
      voiceMode: sp.voiceMode,
      isSpeaking: sp.isSpeaking,
    }));

    const turnTimeoutMs =
      room.gameState?.phase === 'OPENING' ? this.openingAfkTimeoutMs : this.turnAfkTimeoutMs;

    return {
      roomCode: room.roomCode,
      targetScore: room.targetScore,
      wildcardPointValue: room.wildcardPointValue,
      botSpeedMs: room.botSpeedMs,
      botMode: room.botMode,
      status: room.status,
      hostSeatId: room.hostSeatId,
      yourSeatId: viewerSeatId,
      yourSpectatorId: viewerSpectatorId,
      isSpectator,
      seats,
      spectators,
      turnStartedAt: room.turnStartedAt,
      turnTimeoutMs,
      nightRecap: {
        roomCode: room.roomCode,
        roundsCompleted: room.nightRoundsCompleted,
        participants: Array.from(room.nightStats.values()),
        rotationCount: room.rotationCount,
        lastRotationNote: room.lastRotationNote,
      },
      gameState: room.gameState
        ? sanitizeGameStateForSeat(
            room.gameState,
            isSpectator ? '__spectator__' : viewerSeatId
          )
        : null,
    };
  }

  private applyBotPersonasToRoomSeats(room: InternalRoom): void {
    if (room.botMode === 'TONGKRONGAN') {
      let poolIdx = 0;
      for (const seat of room.seats) {
        if (!seat.isBot) continue;
        const personaId = EXTREME_BOT_POOL[poolIdx % EXTREME_BOT_POOL.length]!;
        poolIdx += 1;
        seat.botPersonaId = personaId;
        seat.name = BOT_PERSONAS[personaId].seatName;
        seat.avatarId = getBotAvatarId(personaId);
      }
      return;
    }

    let stdIdx = 0;
    for (const seat of room.seats) {
      if (!seat.isBot) continue;
      if (seat.seatIndex === 0) {
        seat.botPersonaId = 'budi';
        seat.name = DEFAULT_BOT_NAMES[0];
        seat.avatarId = getBotAvatarId('budi');
        continue;
      }
      const personaId = STANDARD_BOT_IDS[stdIdx % STANDARD_BOT_IDS.length]!;
      stdIdx += 1;
      seat.botPersonaId = personaId;
      seat.name = DEFAULT_BOT_NAMES[seat.seatIndex] ?? BOT_PERSONAS[personaId].seatName;
      seat.avatarId = getBotAvatarId(personaId);
    }
  }

  private buildRoomMatchState(room: InternalRoom, extraBannerNote?: string): GameState {
    const playerNames: [string, string, string, string] = [
      room.seats[0]!.name,
      room.seats[1]!.name,
      room.seats[2]!.name,
      room.seats[3]!.name,
    ];
    const p2 = room.seats[1]?.botPersonaId ?? (room.botMode === 'TONGKRONGAN' ? 'hazri' : 'budi');
    const p3 = room.seats[2]?.botPersonaId ?? (room.botMode === 'TONGKRONGAN' ? 'ikwan' : 'sari');
    const p4 = room.seats[3]?.botPersonaId ?? (room.botMode === 'TONGKRONGAN' ? 'yoga' : 'raka');
    const soloDifficulty = room.botMode === 'TONGKRONGAN' ? 'EXTREME' : 'MEDIUM';

    const baseState = createMatch({
      targetScore: room.targetScore,
      wildcardPointValue: room.wildcardPointValue,
      soloDifficulty,
      botPersonas: [p2, p3, p4],
      playerNames,
    });

    const syncedLogs = extraBannerNote
      ? [
          ...baseState.logs,
          {
            id: `rot-${this.now()}`,
            moveNumber: 0,
            playerId: 'system',
            playerName: 'Tongkrongan',
            message: extraBannerNote,
            type: 'info' as const,
            timestamp: this.now(),
          },
        ]
      : baseState.logs;

    return {
      ...baseState,
      logs: syncedLogs,
      players: baseState.players.map((p, idx) => ({
        ...p,
        isBot: room.seats[idx]!.isBot,
        botPersonaId: room.seats[idx]!.isBot ? room.seats[idx]!.botPersonaId : undefined,
      })),
    };
  }

  private getOrInitNightStat(room: InternalRoom, seat: InternalSeat): NightParticipantStats {
    const key = seat.isBot
      ? `bot:${seat.botPersonaId ?? seat.seatId}:${seat.name}`
      : seat.userId
        ? `user:${seat.userId}`
        : `guest:${seat.name.toLowerCase()}`;
    let existing = room.nightStats.get(key);
    if (!existing) {
      existing = {
        key,
        name: seat.name,
        avatarId: seat.avatarId,
        roundsPlayed: 0,
        wins: 0,
        buteCount: 0,
        tomatoesReceived: 0,
        layoffsCount: 0,
        rtCount: 0,
        bottomCount: 0,
        totalNetDelta: 0,
      };
      room.nightStats.set(key, existing);
    } else {
      existing.name = seat.name;
      if (seat.avatarId) existing.avatarId = seat.avatarId;
    }
    return existing;
  }

  private requireParticipant(connId: string): {
    room: InternalRoom;
    seat: InternalSeat | null;
    spectator: InternalSpectator | null;
    participantId: string;
    participantName: string;
    isSpectator: boolean;
  } {
    const entry = this.connToRoom.get(connId);
    if (!entry) {
      throw new Error('Kamu belum bergabung ke room online.');
    }
    const room = this.rooms.get(entry.roomCode);
    if (!room) {
      throw new Error('Room tidak ditemukan atau sudah berakhir.');
    }
    if (entry.spectatorId) {
      const spectator = room.spectators.find((sp) => sp.spectatorId === entry.spectatorId);
      if (!spectator) {
        throw new Error('Data penonton tidak ditemukan.');
      }
      return {
        room,
        seat: null,
        spectator,
        participantId: spectator.spectatorId,
        participantName: spectator.name,
        isSpectator: true,
      };
    }
    const seat = room.seats.find((s) => s.seatId === entry.seatId);
    if (!seat) {
      throw new Error('Kursi pemain tidak ditemukan.');
    }
    return {
      room,
      seat,
      spectator: null,
      participantId: seat.seatId,
      participantName: seat.name,
      isSpectator: false,
    };
  }

  private requireMembership(connId: string): {
    room: InternalRoom;
    seat: InternalSeat;
  } {
    const { room, seat, isSpectator } = this.requireParticipant(connId);
    if (isSpectator || !seat) {
      throw new Error('Penonton hanya bisa menyimak, ngobrol, dan lempar tomat.');
    }
    return { room, seat };
  }

  private requireActiveGame(connId: string): {
    room: InternalRoom;
    seat: InternalSeat;
  } {
    const { room, seat } = this.requireMembership(connId);
    if (room.status !== 'IN_GAME' || !room.gameState) {
      throw new Error('Permainan belum dimulai.');
    }
    return { room, seat };
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 24; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) {
        const idx = crypto.randomInt(0, CODE_ALPHABET.length);
        code += CODE_ALPHABET[idx]!;
      }
      if (!this.rooms.has(code)) return code;
    }
    return `N${crypto.randomInt(1000, 9999)}`;
  }
}
