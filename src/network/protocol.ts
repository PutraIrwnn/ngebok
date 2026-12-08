import type { BotPersonaId, GameState, TurnAction } from '../engine/types';
import type {
  LeaderboardPeriod,
  LeaderboardResponsePayload,
  PeriodicStatsRecord,
} from '../profile/leaderboard';
import type {
  AvatarId,
  FriendEntry,
  FriendRequestEntry,
  ProfileStats,
} from '../profile/profileStore';
import type { EmoteId } from './emotes';

export type RoomSeatStatus = 'HUMAN_ONLINE' | 'HUMAN_OFFLINE' | 'EMPTY_BOT';
export type MicMode = 'OFF' | 'OPEN_MIC' | 'PTT';
export type RoomBotMode = 'STANDARD' | 'TONGKRONGAN';

export interface OnlineSeatSummary {
  seatId: 'p1' | 'p2' | 'p3' | 'p4';
  seatIndex: number;
  name: string;
  avatarId?: AvatarId;
  userId?: string;
  username?: string;
  botPersonaId?: BotPersonaId;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  status: RoomSeatStatus;
  aiControlled?: boolean;
  aiTakeoverReason?: 'OFFLINE' | 'AFK' | null;
  voiceMode?: MicMode;
  isSpeaking?: boolean;
}

export interface OnlineSpectatorSummary {
  spectatorId: string;
  name: string;
  avatarId?: AvatarId;
  userId?: string;
  username?: string;
  connected: boolean;
  voiceMode?: MicMode;
  isSpeaking?: boolean;
}

export interface NightParticipantStats {
  key: string;
  name: string;
  avatarId?: AvatarId;
  roundsPlayed: number;
  wins: number;
  buteCount: number;
  tomatoesReceived: number;
  layoffsCount: number;
  rtCount: number;
  bottomCount: number;
  totalNetDelta: number;
}

export interface NightRecapSummary {
  roomCode: string;
  roundsCompleted: number;
  participants: NightParticipantStats[];
  rotationCount: number;
  lastRotationNote?: string | null;
}

export type RtcSignalPayload =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };

export interface OnlineRoomSnapshot {
  roomCode: string;
  targetScore: 100 | 150 | 200;
  wildcardPointValue: number;
  botSpeedMs: number;
  botMode?: RoomBotMode;
  status: 'LOBBY' | 'IN_GAME';
  hostSeatId: string;
  yourSeatId: 'p1' | 'p2' | 'p3' | 'p4';
  yourSpectatorId?: string | null;
  isSpectator?: boolean;
  seats: OnlineSeatSummary[];
  spectators?: OnlineSpectatorSummary[];
  turnStartedAt?: number;
  turnTimeoutMs?: number;
  nightRecap?: NightRecapSummary;
  /** Present only when status === 'IN_GAME'; opponent hands are masked server-side */
  gameState: GameState | null;
}

export interface OnlineSessionCredentials {
  roomCode: string;
  seatId: 'p1' | 'p2' | 'p3' | 'p4';
  spectatorId?: string;
  isSpectator?: boolean;
  sessionToken: string;
  wsUrl?: string;
  inGame?: boolean;
  savedAt?: number;
}

export interface PublicPlayerDirectoryEntry {
  userId: string;
  displayName: string;
  username?: string;
  avatarId: AvatarId;
  bio?: string;
  stats?: ProfileStats;
  winRate: number;
  roundsPlayed: number;
  online: boolean;
  roomCode?: string | null;
}

export interface CloudProfilePayload {
  userId: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  bio: string;
  stats: ProfileStats;
  soloPeriodic?: PeriodicStatsRecord;
  onlinePeriodic?: PeriodicStatsRecord;
  friends: FriendEntry[];
  incomingFriendRequests?: FriendRequestEntry[];
  outgoingFriendRequests?: FriendRequestEntry[];
  recoveryQuestion?: string;
}

export interface AdminAccountSummary {
  userId: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  bio: string;
  stats: ProfileStats;
  friendsCount: number;
  hasPin: boolean;
  recoveryQuestion?: string;
  updatedAt: number;
  online?: boolean;
  backupCode: string;
}

export type ClientWsMessage =
  | {
      type: 'CREATE_ROOM';
      playerName: string;
      avatarId?: AvatarId;
      userId?: string;
      username?: string;
      targetScore: 100 | 150 | 200;
      wildcardPointValue?: number;
      botSpeedMs: number;
      botMode?: RoomBotMode;
    }
  | {
      type: 'JOIN_ROOM';
      roomCode: string;
      playerName: string;
      avatarId?: AvatarId;
      userId?: string;
      username?: string;
    }
  | {
      type: 'RECONNECT_ROOM';
      roomCode: string;
      seatId: 'p1' | 'p2' | 'p3' | 'p4';
      spectatorId?: string;
      sessionToken: string;
    }
  | {
      type: 'SET_ROOM_BOT_MODE';
      botMode: RoomBotMode;
    }
  | {
      type: 'SWAP_SPECTATOR_SEAT';
      spectatorId: string;
      targetSeatId?: 'p1' | 'p2' | 'p3' | 'p4';
    }
  | {
      type: 'ROTATE_LOSER_MATCH';
    }
  | {
      type: 'SEND_CHAT';
      text: string;
    }
  | {
      type: 'LEAVE_ROOM';
    }
  | {
      type: 'PLAYER_PRESENCE';
      active: boolean;
    }
  | {
      type: 'PLAYER_ACTIVITY';
    }
  | {
      type: 'RESUME_CONTROL';
    }
  | {
      type: 'START_MATCH';
    }
  | {
      type: 'OPEN_RUN';
      cardIds: string[];
      startVal?: number;
    }
  | {
      type: 'DECLARE_BUTE';
    }
  | {
      type: 'TURN_ACTION';
      action: TurnAction;
    }
  | {
      type: 'NEXT_ROUND';
    }
  | {
      type: 'SEND_EMOTE';
      emoteId: EmoteId;
    }
  | {
      type: 'THROW_TOMATO';
      targetSeatId: 'p1' | 'p2' | 'p3' | 'p4';
    }
  | {
      type: 'VOICE_STATE';
      voiceMode: MicMode;
      isSpeaking: boolean;
    }
  | {
      type: 'RTC_SIGNAL';
      toSeatId: string;
      signal: RtcSignalPayload;
    }
  | {
      type: 'REGISTER_PROFILE';
      userId: string;
      displayName: string;
      username?: string;
      avatarId?: AvatarId;
      winRate?: number;
      roundsPlayed?: number;
    }
  | {
      type: 'LOOKUP_PLAYER';
      userId: string;
    }
  | {
      type: 'GET_FRIENDS_STATUS';
      userIds: string[];
    }
  | {
      type: 'INVITE_FRIEND_TO_ROOM';
      targetUserId: string;
      roomCode: string;
    }
  | {
      type: 'SYNC_ACCOUNT';
      userId: string;
      username: string;
      displayName: string;
      avatarId?: AvatarId;
      bio?: string;
      stats: ProfileStats;
      soloPeriodic?: PeriodicStatsRecord;
      friends?: FriendEntry[];
      pin?: string;
      clearPin?: boolean;
      recoveryQuestion?: string;
      recoveryAnswer?: string;
    }
  | {
      type: 'GET_LEADERBOARD';
      period: LeaderboardPeriod;
      viewerUserId?: string;
      syncSnapshot?: {
        userId: string;
        username: string;
        displayName: string;
        avatarId?: AvatarId;
        bio?: string;
        stats: ProfileStats;
        friends?: FriendEntry[];
        soloPeriodic?: PeriodicStatsRecord;
      };
    }
  | {
      type: 'CHECK_RECOVERY_QUESTION';
      identifier: string;
    }
  | {
      type: 'RECOVER_ACCOUNT';
      identifier: string;
      method: 'PIN' | 'RECOVERY';
      secret: string;
      newPin?: string;
    }
  | {
      type: 'GET_FRIEND_STATE';
      userId: string;
    }
  | {
      type: 'SEND_FRIEND_REQUEST';
      fromUserId: string;
      targetIdentifier: string;
      senderSnapshot?: {
        userId: string;
        username: string;
        displayName: string;
        avatarId?: AvatarId;
        bio?: string;
        stats: ProfileStats;
      };
    }
  | {
      type: 'RESPOND_FRIEND_REQUEST';
      userId: string;
      requesterUserId: string;
      accept: boolean;
    }
  | {
      type: 'CANCEL_FRIEND_REQUEST';
      userId: string;
      targetUserId: string;
    }
  | {
      type: 'REMOVE_FRIEND';
      userId: string;
      friendUserId: string;
    }
  | {
      type: 'ADMIN_LIST_ACCOUNTS';
      adminKey: string;
      requesterUserId?: string;
      query?: string;
    }
  | {
      type: 'ADMIN_RESET_ACCOUNT_PIN';
      adminKey: string;
      requesterUserId?: string;
      targetIdentifier: string;
      newPin?: string;
    }
  | {
      type: 'PING';
    };

export type ServerWsMessage =
  | {
      type: 'SESSION_JOINED';
      credentials: OnlineSessionCredentials;
      room: OnlineRoomSnapshot;
    }
  | {
      type: 'ROOM_STATE';
      room: OnlineRoomSnapshot;
    }
  | {
      type: 'EMOTE_BROADCAST';
      seatId: string;
      playerName: string;
      isSpectator?: boolean;
      emoteId: EmoteId;
      timestamp: number;
    }
  | {
      type: 'CHAT_BROADCAST';
      senderId: string;
      senderName: string;
      isSpectator?: boolean;
      text: string;
      timestamp: number;
    }
  | {
      type: 'TOMATO_THROWN';
      fromSeatId: string;
      targetSeatId: 'p1' | 'p2' | 'p3' | 'p4';
      fromName: string;
      targetName: string;
      timestamp: number;
    }
  | {
      type: 'RTC_SIGNAL';
      fromSeatId: string;
      signal: RtcSignalPayload;
    }
  | {
      type: 'ROOM_CLOSED';
      reason: string;
    }
  | {
      type: 'ERROR';
      message: string;
    }
  | {
      type: 'LOOKUP_RESULT';
      queryUserId: string;
      player: PublicPlayerDirectoryEntry | null;
    }
  | {
      type: 'FRIENDS_STATUS';
      friends: PublicPlayerDirectoryEntry[];
    }
  | {
      type: 'FRIEND_INVITE';
      fromUserId: string;
      fromName: string;
      fromAvatarId?: AvatarId;
      roomCode: string;
    }
  | {
      type: 'RECOVERY_QUESTION_RESULT';
      identifier: string;
      found: boolean;
      userId?: string;
      username?: string;
      displayName?: string;
      recoveryQuestion?: string;
      hasPin: boolean;
    }
  | {
      type: 'ACCOUNT_RECOVERED';
      profile: CloudProfilePayload;
      resetPinApplied?: boolean;
    }
  | {
      type: 'LEADERBOARD_RESULT';
      leaderboard: LeaderboardResponsePayload;
    }
  | {
      type: 'FRIEND_STATE';
      userId: string;
      friends: FriendEntry[];
      incomingRequests: FriendRequestEntry[];
      outgoingRequests: FriendRequestEntry[];
      friendsDirectory?: PublicPlayerDirectoryEntry[];
      notice?: string;
    }
  | {
      type: 'ADMIN_ACCOUNTS_RESULT';
      totalAccounts: number;
      accounts: AdminAccountSummary[];
      rawExportJson: string;
    }
  | {
      type: 'ADMIN_PIN_RESET_RESULT';
      userId: string;
      username: string;
      displayName: string;
      cleared: boolean;
    }
  | {
      type: 'PONG';
    };
