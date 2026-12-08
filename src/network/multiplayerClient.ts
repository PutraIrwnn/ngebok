/// <reference types="vite/client" />
import type { EmoteId } from './emotes';
import type {
  ClientWsMessage,
  CloudProfilePayload,
  OnlineRoomSnapshot,
  OnlineSessionCredentials,
  PublicPlayerDirectoryEntry,
  RtcSignalPayload,
  ServerWsMessage,
} from './protocol';
import type { LeaderboardResponsePayload } from '../profile/leaderboard';
import type { AvatarId } from '../profile/profileStore';

const SESSION_STORAGE_KEY = 'ngebok_online_session_v2';
const LEGACY_SESSION_STORAGE_KEY = 'ngebok_online_session_v1';
const SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours max session recovery window

export type WsConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED';

export function getDefaultWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured && configured.trim()) {
    return configured.trim();
  }
  if (typeof window === 'undefined') {
    return 'ws://127.0.0.1:3001/ws';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function loadSavedOnlineSession(): OnlineSessionCredentials | null {
  try {
    const raw =
      window.localStorage.getItem(SESSION_STORAGE_KEY) ??
      window.sessionStorage.getItem(LEGACY_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnlineSessionCredentials>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.seatId === 'string' &&
      typeof parsed.sessionToken === 'string'
    ) {
      if (
        typeof parsed.savedAt === 'number' &&
        Date.now() - parsed.savedAt > SESSION_MAX_AGE_MS
      ) {
        saveOnlineSession(null);
        return null;
      }
      return parsed as OnlineSessionCredentials;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveOnlineSession(creds: OnlineSessionCredentials | null): void {
  try {
    if (!creds) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.sessionStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    } else {
      const payload: OnlineSessionCredentials = {
        ...creds,
        savedAt: creds.savedAt ?? Date.now(),
      };
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
      window.sessionStorage.setItem(LEGACY_SESSION_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export interface MultiplayerClientHandlers {
  onStatusChange: (status: WsConnectionStatus) => void;
  onRoomUpdate: (room: OnlineRoomSnapshot) => void;
  onEmote?: (payload: {
    seatId: string;
    playerName: string;
    isSpectator?: boolean;
    emoteId: EmoteId;
    timestamp: number;
  }) => void;
  onChat?: (payload: {
    senderId: string;
    senderName: string;
    isSpectator?: boolean;
    text: string;
    timestamp: number;
  }) => void;
  onTomatoThrown?: (payload: {
    fromSeatId: string;
    targetSeatId: 'p1' | 'p2' | 'p3' | 'p4';
    fromName: string;
    targetName: string;
    timestamp: number;
  }) => void;
  onRtcSignal?: (fromSeatId: string, signal: RtcSignalPayload) => void;
  onLookupResult?: (queryUserId: string, player: PublicPlayerDirectoryEntry | null) => void;
  onFriendsStatus?: (friends: PublicPlayerDirectoryEntry[]) => void;
  onFriendInvite?: (invite: {
    fromUserId: string;
    fromName: string;
    fromAvatarId?: AvatarId;
    roomCode: string;
  }) => void;
  onRecoveryQuestionResult?: (res: {
    identifier: string;
    found: boolean;
    userId?: string;
    username?: string;
    displayName?: string;
    recoveryQuestion?: string;
    hasPin: boolean;
  }) => void;
  onAccountRecovered?: (profile: CloudProfilePayload, resetPinApplied?: boolean) => void;
  onLeaderboardResult?: (leaderboard: LeaderboardResponsePayload) => void;
  onFriendState?: (state: Extract<ServerWsMessage, { type: 'FRIEND_STATE' }>) => void;
  onRoomClosed: (reason: string) => void;
  onError: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private wsUrl = getDefaultWsUrl();
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private credentials: OnlineSessionCredentials | null = null;
  private intentionalClose = false;
  private lifecycleBound = false;
  private handlers: MultiplayerClientHandlers;

  constructor(handlers: MultiplayerClientHandlers) {
    this.handlers = handlers;
  }

  private readonly handleWindowOnline = () => {
    if (!this.intentionalClose && this.credentials) {
      this.reconnectNow();
    }
  };

  private readonly handleVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.credentials) {
        this.send({ type: 'PLAYER_PRESENCE', active: false });
      }
      return;
    }

    if (document.visibilityState === 'visible') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        if (this.credentials) {
          this.send({ type: 'PLAYER_PRESENCE', active: true });
        }
        this.send({ type: 'PING' });
      } else if (!this.intentionalClose && this.credentials) {
        this.reconnectNow();
      }
    }
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.lifecycleBound = true;
    window.addEventListener('online', this.handleWindowOnline);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private unbindLifecycleListeners(): void {
    if (!this.lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.lifecycleBound = false;
    window.removeEventListener('online', this.handleWindowOnline);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private reconnectNow(): void {
    if (this.intentionalClose || !this.credentials) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const creds = this.credentials;
    this.connect(
      creds.wsUrl || this.wsUrl,
      {
        type: 'RECONNECT_ROOM',
        roomCode: creds.roomCode,
        seatId: creds.seatId,
        spectatorId: creds.spectatorId,
        sessionToken: creds.sessionToken,
      },
      creds
    );
  }

  getCredentials(): OnlineSessionCredentials | null {
    return this.credentials;
  }

  sendOrConnect(wsUrl: string, message: ClientWsMessage): void {
    const targetUrl = wsUrl.trim() || getDefaultWsUrl();
    if (
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      this.wsUrl === targetUrl &&
      !this.credentials
    ) {
      this.send(message);
      return;
    }
    this.connect(targetUrl, message);
  }

  connect(
    wsUrl: string,
    initialMessage: ClientWsMessage,
    existingCredentials: OnlineSessionCredentials | null = null
  ): void {
    this.disconnect(false);
    this.intentionalClose = false;
    this.wsUrl = wsUrl.trim() || getDefaultWsUrl();
    if (existingCredentials) {
      this.credentials = { ...existingCredentials, wsUrl: existingCredentials.wsUrl || this.wsUrl };
    }
    this.bindLifecycleListeners();

    this.handlers.onStatusChange('CONNECTING');

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.wsUrl);
    } catch {
      this.handlers.onStatusChange('DISCONNECTED');
      this.handlers.onError(`Alamat WebSocket tidak valid: ${this.wsUrl}`);
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.reconnectAttempts = 0;
      this.handlers.onStatusChange('CONNECTED');
      this.send(initialMessage);
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden' &&
        this.credentials
      ) {
        this.send({ type: 'PLAYER_PRESENCE', active: false });
      }
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
      let msg: ServerWsMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerWsMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'SESSION_JOINED':
          this.reconnectAttempts = 0;
          this.credentials = {
            ...msg.credentials,
            wsUrl: this.wsUrl,
            inGame: msg.room.status === 'IN_GAME',
            savedAt: Date.now(),
          };
          saveOnlineSession(this.credentials);
          this.handlers.onRoomUpdate(msg.room);
          break;
        case 'ROOM_STATE':
          this.reconnectAttempts = 0;
          if (this.credentials) {
            this.credentials = {
              ...this.credentials,
              inGame: msg.room.status === 'IN_GAME',
              savedAt: Date.now(),
            };
            saveOnlineSession(this.credentials);
          }
          this.handlers.onRoomUpdate(msg.room);
          break;
        case 'EMOTE_BROADCAST':
          this.handlers.onEmote?.({
            seatId: msg.seatId,
            playerName: msg.playerName,
            isSpectator: msg.isSpectator,
            emoteId: msg.emoteId,
            timestamp: msg.timestamp,
          });
          break;
        case 'CHAT_BROADCAST':
          this.handlers.onChat?.({
            senderId: msg.senderId,
            senderName: msg.senderName,
            isSpectator: msg.isSpectator,
            text: msg.text,
            timestamp: msg.timestamp,
          });
          break;
        case 'TOMATO_THROWN':
          this.handlers.onTomatoThrown?.({
            fromSeatId: msg.fromSeatId,
            targetSeatId: msg.targetSeatId,
            fromName: msg.fromName,
            targetName: msg.targetName,
            timestamp: msg.timestamp,
          });
          break;
        case 'RTC_SIGNAL':
          this.handlers.onRtcSignal?.(msg.fromSeatId, msg.signal);
          break;
        case 'LOOKUP_RESULT':
          this.handlers.onLookupResult?.(msg.queryUserId, msg.player);
          break;
        case 'FRIENDS_STATUS':
          this.handlers.onFriendsStatus?.(msg.friends);
          break;
        case 'FRIEND_INVITE':
          this.handlers.onFriendInvite?.({
            fromUserId: msg.fromUserId,
            fromName: msg.fromName,
            fromAvatarId: msg.fromAvatarId,
            roomCode: msg.roomCode,
          });
          break;
        case 'RECOVERY_QUESTION_RESULT':
          this.handlers.onRecoveryQuestionResult?.(msg);
          break;
        case 'ACCOUNT_RECOVERED':
          this.handlers.onAccountRecovered?.(msg.profile, msg.resetPinApplied);
          break;
        case 'LEADERBOARD_RESULT':
          this.handlers.onLeaderboardResult?.(msg.leaderboard);
          break;
        case 'FRIEND_STATE':
          this.handlers.onFriendState?.(msg);
          break;
        case 'ROOM_CLOSED':
          this.intentionalClose = true;
          this.credentials = null;
          saveOnlineSession(null);
          this.handlers.onRoomClosed(msg.reason);
          this.disconnect(false);
          break;
        case 'ERROR':
          this.handlers.onError(msg.message);
          break;
        case 'PONG':
          break;
      }
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      this.handlers.onStatusChange('DISCONNECTED');
      if (!this.credentials) {
        this.handlers.onError(
          'Gagal terhubung ke server multiplayer. Pastikan server Node WS sedang aktif.'
        );
      }
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.stopHeartbeat();
      this.ws = null;
      this.handlers.onStatusChange('DISCONNECTED');

      if (!this.intentionalClose && this.credentials) {
        const creds = this.credentials;
        const delayMs = Math.min(5000, 1000 + this.reconnectAttempts * 1000);
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => {
          this.connect(
            creds.wsUrl || this.wsUrl,
            {
              type: 'RECONNECT_ROOM',
              roomCode: creds.roomCode,
              seatId: creds.seatId,
              spectatorId: creds.spectatorId,
              sessionToken: creds.sessionToken,
            },
            creds
          );
        }, delayMs);
      }
    };
  }

  send(msg: ClientWsMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  leaveAndDisconnect(): void {
    this.intentionalClose = true;
    this.credentials = null;
    saveOnlineSession(null);
    this.send({ type: 'LEAVE_ROOM' });
    this.disconnect(true);
  }

  disconnect(clearCreds = true): void {
    this.intentionalClose = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (clearCreds) {
      this.credentials = null;
      this.reconnectAttempts = 0;
      this.unbindLifecycleListeners();
      saveOnlineSession(null);
    }
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.close();
      } catch {
        // Ignore close errors
      }
    }
    this.handlers.onStatusChange('DISCONNECTED');
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.send({ type: 'PING' });
    }, 25_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

export function sendOneShotWsRequest(
  wsUrl: string,
  payload: ClientWsMessage,
  timeoutMs = 5000
): Promise<ServerWsMessage> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        ws?.close();
      } catch {
        // ignore close error
      }
      reject(new Error('Koneksi ke server melebihi batas waktu.'));
    }, timeoutMs);

    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore close error
      }
      fn();
    };

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      finish(() => reject(new Error('Gagal membuka koneksi WebSocket ke server.')));
      return;
    }

    ws.onopen = () => {
      try {
        ws?.send(JSON.stringify(payload));
      } catch {
        finish(() => reject(new Error('Gagal mengirim permintaan ke server.')));
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerWsMessage;
        if (msg.type === 'PONG') return;
        if (msg.type === 'ERROR') {
          finish(() => reject(new Error(msg.message)));
          return;
        }
        finish(() => resolve(msg));
      } catch {
        finish(() => reject(new Error('Respon server tidak valid.')));
      }
    };

    ws.onerror = () => {
      finish(() => reject(new Error('Gagal terhubung ke server NGEBOK.')));
    };

    ws.onclose = () => {
      finish(() => reject(new Error('Koneksi server ditutup sebelum ada jawaban.')));
    };
  });
}
