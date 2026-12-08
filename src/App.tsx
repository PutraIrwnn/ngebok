import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  History,
  Home,
  Layers,
  LogOut,
  Music,
  Radio,
  RotateCw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine, type AudioSettings } from './audio/soundEngine';
import { DealOverlay } from './components/DealOverlay';
import {
  FriendProfileModal,
  type InspectablePlayerTarget,
} from './components/FriendProfileModal';
import { HandDock, type PendingPlacementChoice } from './components/HandDock';
import { HomeScreen } from './components/HomeScreen';
import { LeaderboardModal } from './components/LeaderboardModal';
import { PlayerSeat } from './components/PlayerSeat';
import { PlayingCard } from './components/PlayingCard';
import { ProfileModal } from './components/ProfileModal';
import { RulesDrawer } from './components/RulesDrawer';
import {
  applyServerFriendState,
  createAccount,
  deleteAccount,
  getActiveProfile,
  getProfileWinRate,
  importProfileCode,
  loadProfileState,
  loginAccount,
  logoutToGuest,
  mergeRecoveredServerProfile,
  parseFriendInput,
  recordRoundOutcomeForActiveProfile,
  removeFriendFromActiveProfile,
  resetPinWithRecovery,
  syncFriendsSnapshot,
  updateActiveProfile,
  type AvatarId,
  type PlayerProfile,
  type ProfileRegistryState,
} from './profile/profileStore';
import { ScoreboardModal } from './components/ScoreboardModal';
import { TableMeldGroup } from './components/TableMeldGroup';
import { UpdateBanner } from './components/UpdateBanner';
import { VoiceControlsBar } from './components/TableSocialControls';
import { chooseBotOpeningMove, chooseBotTurnAction } from './engine/botAI';
import {
  BOT_PERSONAS,
  EXTREME_BOT_POOL,
  pickRandomExtremeTrio,
  pickRizkyTaunt,
  pickYogaTaunt,
  STANDARD_BOT_IDS,
} from './engine/botPersonalities';
import {
  applyTurnAction,
  createMatch,
  declareBute,
  startNextRound,
  submitOpeningRun,
} from './engine/gameEngine';
import { sortHandCards, type HandSortMode } from './engine/sort';
import {
  loadSavedSoloSession,
  saveSoloSession,
} from './engine/soloSession';
import type {
  BotPersonaId,
  ExtremeTableEvent,
  GameState,
  SoloDifficulty,
} from './engine/types';
import {
  findValidRunLayOffs,
  findValidRunPlacements,
} from './engine/validator';
import {
  getTableEmote,
  type EmoteId,
  type TableEmote,
} from './network/emotes';
import type {
  LeaderboardPeriod,
  LeaderboardResponsePayload,
} from './profile/leaderboard';
import {
  APP_VERSION,
  applyAppUpdateAndReload,
  checkForAppUpdate,
  SW_UPDATE_EVENT,
} from './network/appUpdater';
import {
  getDefaultWsUrl,
  loadSavedOnlineSession,
  MultiplayerClient,
  sendOneShotWsRequest,
  type WsConnectionStatus,
} from './network/multiplayerClient';
import type {
  AdminAccountSummary,
  ClientWsMessage,
  MicMode,
  NightRecapSummary,
  OnlineRoomSnapshot,
  OnlineSessionCredentials,
  PublicPlayerDirectoryEntry,
  RoomBotMode,
  ServerWsMessage,
} from './network/protocol';
import { VoiceChatManager } from './network/voiceChat';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const BOT_PERSONALITIES: Record<string, { pace: number; phrases: string[] }> = {
  p1: {
    pace: 1.0,
    phrases: ['Lagi cek kartu…', 'Nimbang langkah…', 'Lagi liat meja…'],
  },
  p2: {
    pace: 1.05,
    phrases: ['Lagi cek kartu…', 'Nimbang langkah…', 'Lagi liat meja…'],
  },
  p3: {
    pace: 0.88,
    phrases: ['Cari celah tempel…', 'Lagi pilah kartu…', 'Cek seri di meja…'],
  },
  p4: {
    pace: 1.18,
    phrases: ['Lagi mikir dulu…', 'Ngitung kombinasi…', 'Cek kartu mati…'],
  },
};

function getNaturalBotThinkingLabel(botId: string, moveSeed: number): string {
  const persona = BOT_PERSONALITIES[botId];
  if (!persona) return 'Lagi mikir…';
  return persona.phrases[moveSeed % persona.phrases.length] ?? 'Lagi mikir…';
}

function readInitialInviteCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const code = new URLSearchParams(window.location.search).get('room') ?? '';
    return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  } catch {
    return '';
  }
}

function readInitialFriendLink(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('addfriend') ? window.location.search : '';
  } catch {
    return '';
  }
}

export function App() {
  const initialInviteCode = useMemo(() => readInitialInviteCode(), []);
  const initialOnlineSession = useMemo<OnlineSessionCredentials | null>(() => {
    const saved = loadSavedOnlineSession();
    if (!saved) return null;
    if (initialInviteCode && saved.roomCode !== initialInviteCode) return null;
    return saved;
  }, [initialInviteCode]);
  const initialSoloSession = useMemo(() => {
    if (initialInviteCode || initialOnlineSession) return null;
    return loadSavedSoloSession();
  }, [initialInviteCode, initialOnlineSession]);
  const [reconnectingOnlineSession, setReconnectingOnlineSession] =
    useState<OnlineSessionCredentials | null>(() => initialOnlineSession);
  const [pendingFriendLink, setPendingFriendLink] = useState<string>(() => readInitialFriendLink());
  const parsedPendingFriend = useMemo(
    () => (pendingFriendLink ? parseFriendInput(pendingFriendLink) : null),
    [pendingFriendLink]
  );
  const [screen, setScreen] = useState<'HOME' | 'GAME'>(() =>
    initialSoloSession?.screen === 'GAME' ? 'GAME' : 'HOME'
  );
  const [playMode, setPlayMode] = useState<'SOLO' | 'ONLINE'>(() =>
    initialOnlineSession ? 'ONLINE' : 'SOLO'
  );
  const [lobbyTab, setLobbyTab] = useState<'SOLO' | 'ONLINE'>(() =>
    initialInviteCode || initialOnlineSession ? 'ONLINE' : 'SOLO'
  );
  const [wsUrl, setWsUrl] = useState<string>(
    () => initialOnlineSession?.wsUrl || getDefaultWsUrl()
  );
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('DISCONNECTED');
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [hasActiveMatch, setHasActiveMatch] = useState(() => Boolean(initialSoloSession));
  const [profileState, setProfileState] = useState<ProfileRegistryState>(() => loadProfileState());
  const activeProfile = useMemo(() => getActiveProfile(profileState), [profileState]);
  const activeProfileRef = useRef<PlayerProfile | null>(activeProfile);
  activeProfileRef.current = activeProfile;
  const [profileOpen, setProfileOpen] = useState(false);
  const profileActionNonceRef = useRef(0);
  const [profileTabRequest, setProfileTabRequest] = useState<{
    tab: 'ACCOUNT' | 'FRIENDS' | 'CREATE' | 'SWITCH';
    nonce: number;
  } | null>(null);
  const [friendPrefillRequest, setFriendPrefillRequest] = useState<{
    value: string;
    nonce: number;
  } | null>(null);
  const [friendLiveMap, setFriendLiveMap] = useState<Map<string, PublicPlayerDirectoryEntry>>(
    () => new Map()
  );
  const [incomingFriendInvite, setIncomingFriendInvite] = useState<{
    fromUserId: string;
    fromName: string;
    roomCode: string;
  } | null>(null);
  const [inspectedPlayer, setInspectedPlayer] = useState<InspectablePlayerTarget | null>(null);
  const [tomatoAiming, setTomatoAiming] = useState(false);
  const [flyingTomato, setFlyingTomato] = useState<{
    id: string;
    fromSeatId: string;
    targetSeatId: string;
  } | null>(null);
  const [tomatoImpactSeatId, setTomatoImpactSeatId] = useState<string | null>(null);
  const [tomatoStains, setTomatoStains] = useState<Record<string, number>>({});
  const tomatoTimersRef = useRef<{
    fly?: number;
    hit?: number;
    stains: Map<string, number>;
  }>({ stains: new Map() });
  const lastActivitySentAtRef = useRef<number>(0);
  const [playerName, setPlayerName] = useState(() => {
    if (initialSoloSession?.playerName) return initialSoloSession.playerName;
    const initial = getActiveProfile(loadProfileState());
    return initial?.displayName ?? 'Kamu';
  });
  const [targetScore, setTargetScore] = useState<100 | 150 | 200>(
    () => initialSoloSession?.targetScore ?? 150
  );
  const [wildcardPointValue, setWildcardPointValue] = useState<number>(
    () => initialSoloSession?.wildcardPointValue ?? 10
  );
  const [botSpeedMs, setBotSpeedMs] = useState<number>(
    () => initialSoloSession?.botSpeedMs ?? 900
  );
  const [soloDifficulty, setSoloDifficulty] = useState<SoloDifficulty>(
    () => initialSoloSession?.soloDifficulty ?? 'MEDIUM'
  );
  const [extremeSquad, setExtremeSquad] = useState<[BotPersonaId, BotPersonaId, BotPersonaId]>(
    () => initialSoloSession?.extremeSquad ?? ['hazri', 'ikwan', 'yoga']
  );
  const [extremeBanner, setExtremeBanner] = useState<ExtremeTableEvent | null>(null);
  const lastExtremeIdRef = useRef<string | null>(
    initialSoloSession?.gameState.lastExtremeEvent?.id ?? null
  );
  const [gameState, setGameState] = useState<GameState>(
    () =>
      initialSoloSession?.gameState ??
      createMatch({ targetScore: 150, wildcardPointValue: 10, soloDifficulty: 'MEDIUM' })
  );
  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;
  const [sortMode, setSortMode] = useState<HandSortMode>(
    () => initialSoloSession?.sortMode ?? 'DEALT'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [pendingPlacement, setPendingPlacement] =
    useState<PendingPlacementChoice | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [isLandscapeViewport, setIsLandscapeViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : true
  );
  const [orientationNotice, setOrientationNotice] = useState<string | null>(null);
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [updateInfo, setUpdateInfo] = useState<{
    available: boolean;
    version: string;
    dismissed: boolean;
  }>({
    available: false,
    version: APP_VERSION,
    dismissed: false,
  });
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateCheckNotice, setUpdateCheckNotice] = useState<string | null>(null);
  const [isDealing, setIsDealing] = useState(false);
  const [dealCycleKey, setDealCycleKey] = useState(1);
  const [isRedealAnim, setIsRedealAnim] = useState(false);
  const [recentMeldId, setRecentMeldId] = useState<string | null>(null);
  const [newlyAddedCardIds, setNewlyAddedCardIds] = useState<Set<string>>(() => new Set());
  const prevMeldsCardsRef = useRef<Map<string, Set<string>>>(
    initialSoloSession
      ? new Map(
          initialSoloSession.gameState.tableMelds.map((m) => [
            m.id,
            new Set(m.cards.map((c) => c.id)),
          ])
        )
      : new Map()
  );
  const prevRedealCountRef = useRef(initialSoloSession?.gameState.redealCount ?? 0);
  const [tossBurst, setTossBurst] = useState<{
    id: string;
    playerId: string;
    isDiscard: boolean;
  } | null>(null);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    soundEngine.getSettings()
  );
  const lastSoundLogIdRef = useRef<string | null>(
    initialSoloSession?.gameState.logs.at(-1)?.id ?? null
  );
  const [micMode, setMicMode] = useState<MicMode>('OFF');
  const [pttPressed, setPttPressed] = useState(false);
  const [isLocalSpeaking, setIsLocalSpeaking] = useState(false);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [activeEmotes, setActiveEmotes] = useState<
    Record<string, { emote: TableEmote; key: number }>
  >({});
  const [spectatorBannerMsg, setSpectatorBannerMsg] = useState<{
    key: number;
    senderName: string;
    emoji: string;
    text: string;
  } | null>(null);
  const spectatorBannerTimerRef = useRef<number | null>(null);
  const [soloTurnStartedAt, setSoloTurnStartedAt] = useState<number>(() => Date.now());
  const [soloNightRecap, setSoloNightRecap] = useState<NightRecapSummary>({
    roomCode: 'SOLO',
    roundsCompleted: 0,
    participants: [],
    rotationCount: 0,
  });
  const soloLastRecordedRoundRef = useRef<number>(0);
  const soloLastRecordedLogRef = useRef<string | null>(null);
  const wsClientRef = useRef<MultiplayerClient | null>(null);
  const presenceAttemptKeyRef = useRef<string | null>(null);
  const leaderboardPendingRef = useRef<((res: LeaderboardResponsePayload) => void) | null>(null);
  const friendPendingRef = useRef<{
    resolve: (res: Extract<ServerWsMessage, { type: 'FRIEND_STATE' }>) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const voiceRef = useRef<VoiceChatManager | null>(null);
  const emoteTimersRef = useRef<Map<string, number>>(new Map());
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const prevOnlineRoundRef = useRef(0);
  const prevOnlineRedealRef = useRef(0);

  const showCustomEmoteBubble = useCallback(
    (seatId: string, emoji: string, label: string, durationMs = 2600) => {
      const key = Date.now() + Math.random();
      const emote: TableEmote = { id: 'laugh', emoji, label };
      setActiveEmotes((prev) => ({ ...prev, [seatId]: { emote, key } }));

      const prevTimer = emoteTimersRef.current.get(seatId);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
      }
      const timer = window.setTimeout(() => {
        emoteTimersRef.current.delete(seatId);
        setActiveEmotes((prev) => {
          if (prev[seatId]?.key !== key) return prev;
          const copy = { ...prev };
          delete copy[seatId];
          return copy;
        });
      }, durationMs);
      emoteTimersRef.current.set(seatId, timer);
    },
    []
  );

  const showSpectatorMsg = useCallback((senderName: string, emoji: string, text: string) => {
    const key = Date.now() + Math.random();
    setSpectatorBannerMsg({ key, senderName, emoji, text });
    if (spectatorBannerTimerRef.current !== null) {
      window.clearTimeout(spectatorBannerTimerRef.current);
    }
    spectatorBannerTimerRef.current = window.setTimeout(() => {
      spectatorBannerTimerRef.current = null;
      setSpectatorBannerMsg((curr) => (curr?.key === key ? null : curr));
    }, 3200);
  }, []);

  const showEmoteBubble = useCallback(
    (seatId: string, emoteId: EmoteId) => {
      const emote = getTableEmote(emoteId);
      if (!emote) return;
      soundEngine.playEmoteSfx(emote.id);
      showCustomEmoteBubble(seatId, emote.emoji, emote.label, 2600);
    },
    [showCustomEmoteBubble]
  );

  const triggerTomatoThrow = useCallback(
    (fromSeatId: string, targetSeatId: string, fromName: string) => {
      if (tomatoTimersRef.current.fly) window.clearTimeout(tomatoTimersRef.current.fly);
      if (tomatoTimersRef.current.hit) window.clearTimeout(tomatoTimersRef.current.hit);
      const id = `${Date.now()}-${Math.random()}`;
      setFlyingTomato({ id, fromSeatId, targetSeatId });
      setTomatoImpactSeatId(null);

      tomatoTimersRef.current.fly = window.setTimeout(() => {
        setFlyingTomato((curr) => (curr?.id === id ? null : curr));
        setTomatoImpactSeatId(targetSeatId);
        soundEngine.playTomatoSplat();
        showCustomEmoteBubble(targetSeatId, '🍅', `Kena tomat ${fromName}!`, 2400);

        if (playModeRef.current === 'SOLO') {
          const targetPlayer = gameStateRef.current.players.find((p) => p.id === targetSeatId);
          if (targetPlayer) {
            setSoloNightRecap((prev) => {
              const idx = prev.participants.findIndex((p) => p.key === targetPlayer.id);
              const nextList = [...prev.participants];
              if (idx >= 0) {
                nextList[idx] = {
                  ...nextList[idx]!,
                  name: targetPlayer.name,
                  tomatoesReceived: nextList[idx]!.tomatoesReceived + 1,
                };
              } else {
                nextList.push({
                  key: targetPlayer.id,
                  name: targetPlayer.name,
                  roundsPlayed: 0,
                  wins: 0,
                  buteCount: 0,
                  tomatoesReceived: 1,
                  layoffsCount: 0,
                  rtCount: 0,
                  bottomCount: 0,
                  totalNetDelta: 0,
                });
              }
              return { ...prev, participants: nextList };
            });
          }
        }

        const stainKey = Date.now() + Math.random();
        setTomatoStains((prev) => ({ ...prev, [targetSeatId]: stainKey }));
        const prevStainTimer = tomatoTimersRef.current.stains.get(targetSeatId);
        if (prevStainTimer !== undefined) window.clearTimeout(prevStainTimer);
        const stainTimer = window.setTimeout(() => {
          tomatoTimersRef.current.stains.delete(targetSeatId);
          setTomatoStains((prev) => {
            if (prev[targetSeatId] !== stainKey) return prev;
            const next = { ...prev };
            delete next[targetSeatId];
            return next;
          });
        }, 4200);
        tomatoTimersRef.current.stains.set(targetSeatId, stainTimer);

        tomatoTimersRef.current.hit = window.setTimeout(() => {
          setTomatoImpactSeatId((curr) => (curr === targetSeatId ? null : curr));
        }, 650);
      }, 480);
    },
    [showCustomEmoteBubble]
  );

  useEffect(() => {
    if (screen !== 'GAME') {
      setTomatoAiming(false);
      setLeaveConfirmOpen(false);
    }
  }, [screen]);

  useEffect(() => {
    if (!tomatoAiming) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTomatoAiming(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tomatoAiming]);

  // Initialize persistent WebSocket client, P2P Voice manager & auto-restore session
  useEffect(() => {
    const voice = new VoiceChatManager({
      sendSignal: (toSeatId, signal) => {
        wsClientRef.current?.send({ type: 'RTC_SIGNAL', toSeatId, signal });
      },
      onVoiceStateBroadcast: (mode, speaking) => {
        setIsLocalSpeaking(speaking);
        wsClientRef.current?.send({
          type: 'VOICE_STATE',
          voiceMode: mode,
          isSpeaking: speaking,
        });
      },
      onError: (message) => {
        soundEngine.playError();
        setErrorToast(message);
      },
    });
    voiceRef.current = voice;

    const client = new MultiplayerClient({
      onStatusChange: (status) => {
        setWsStatus(status);
      },
      onRoomUpdate: (room) => {
        setOnlineError(null);
        setOnlineRoom(room);
        setReconnectingOnlineSession(null);
        saveSoloSession(null);
        setHasActiveMatch(false);
        setPlayMode('ONLINE');
        setLobbyTab('ONLINE');
        const myVoicePeerId = room.isSpectator
          ? room.yourSpectatorId ?? 'spec-1'
          : room.yourSeatId;
        voice.syncPeers(myVoicePeerId, room.seats, room.spectators ?? []);

        if (room.status === 'IN_GAME' && room.gameState) {
          const nextRound = room.gameState.roundNumber;
          const nextRedeal = room.gameState.redealCount;
          const enteringGame = screenRef.current !== 'GAME';
          const roundChanged = nextRound !== prevOnlineRoundRef.current;
          const redealChanged = nextRedeal > prevOnlineRedealRef.current;

          if (enteringGame || roundChanged || redealChanged) {
            prevOnlineRoundRef.current = nextRound;
            prevOnlineRedealRef.current = nextRedeal;
            lastSoundLogIdRef.current =
              room.gameState.logs[room.gameState.logs.length - 1]?.id ?? null;
            prevMeldsCardsRef.current = new Map();
            setSelectedIds(new Set());
            setPendingPlacement(null);
            setErrorToast(null);
            setIsRedealAnim(redealChanged && !enteringGame && !roundChanged);
            setIsDealing(true);
            setDealCycleKey((k) => k + 1);
            soundEngine.playDealShuffle();
          }

          gameStateRef.current = room.gameState;
          setGameState(room.gameState);
          setScreen('GAME');
        } else if (room.status === 'LOBBY') {
          prevOnlineRoundRef.current = 0;
          prevOnlineRedealRef.current = 0;
          if (screenRef.current === 'GAME') {
            setIsDealing(false);
            setScreen('HOME');
          }
        }
      },
      onEmote: (payload) => {
        if (payload.isSpectator) {
          const emote = getTableEmote(payload.emoteId);
          if (emote) {
            soundEngine.playEmoteSfx(emote.id);
            showSpectatorMsg(payload.playerName, emote.emoji, emote.label);
          }
          return;
        }
        showEmoteBubble(payload.seatId, payload.emoteId);
      },
      onChat: (payload) => {
        soundEngine.playCardSelect(true);
        if (payload.isSpectator) {
          showSpectatorMsg(payload.senderName, '💬', payload.text);
          return;
        }
        showCustomEmoteBubble(payload.senderId, '💬', payload.text, 3200);
      },
      onTomatoThrown: (payload) => {
        triggerTomatoThrow(payload.fromSeatId, payload.targetSeatId, payload.fromName);
      },
      onRtcSignal: (fromSeatId, signal) => {
        void voice.handleSignal(fromSeatId, signal);
      },
      onLookupResult: (_queryUserId, player) => {
        if (!player) return;
        setFriendLiveMap((prev) => {
          const next = new Map(prev);
          next.set(player.userId, player);
          return next;
        });
        setProfileState((prev) => syncFriendsSnapshot(prev, [player]));
      },
      onFriendsStatus: (friends) => {
        setFriendLiveMap((prev) => {
          const next = new Map(prev);
          for (const f of friends) next.set(f.userId, f);
          return next;
        });
        setProfileState((prev) => syncFriendsSnapshot(prev, friends));
      },
      onFriendInvite: (invite) => {
        soundEngine.playCardSelect(true);
        setIncomingFriendInvite({
          fromUserId: invite.fromUserId,
          fromName: invite.fromName,
          roomCode: invite.roomCode,
        });
      },
      onLeaderboardResult: (leaderboard) => {
        const resolver = leaderboardPendingRef.current;
        if (resolver) {
          leaderboardPendingRef.current = null;
          resolver(leaderboard);
        }
      },
      onFriendState: (payload) => {
        setProfileState((prev) => applyServerFriendState(prev, payload.userId, payload));
        const dir = payload.friendsDirectory;
        if (dir && dir.length > 0) {
          setFriendLiveMap((prev) => {
            const next = new Map(prev);
            for (const entry of dir) next.set(entry.userId, entry);
            return next;
          });
        }
        const pending = friendPendingRef.current;
        if (pending) {
          friendPendingRef.current = null;
          pending.resolve(payload);
        }
      },
      onRoomClosed: (reason) => {
        voice.dispose();
        setMicMode('OFF');
        setPttPressed(false);
        setIsLocalSpeaking(false);
        setOnlineRoom(null);
        setReconnectingOnlineSession(null);
        setPlayMode('SOLO');
        setOnlineError(reason);
        setIsDealing(false);
        setScreen('HOME');
      },
      onError: (message) => {
        const pendingFriend = friendPendingRef.current;
        if (pendingFriend) {
          friendPendingRef.current = null;
          pendingFriend.reject(new Error(message));
          return;
        }
        if (playModeRef.current === 'ONLINE' && screenRef.current === 'GAME') {
          soundEngine.playError();
          setErrorToast(message);
        } else {
          setOnlineError(message);
        }
      },
    });

    wsClientRef.current = client;

    // Attempt silent session recovery if user reloaded or reopened PWA mid-match (unless opening a new ?room= link)
    const saved = loadSavedOnlineSession();
    if (saved && (!initialInviteCode || saved.roomCode === initialInviteCode)) {
      const targetWsUrl = saved.wsUrl || getDefaultWsUrl();
      if (saved.wsUrl) {
        setWsUrl(saved.wsUrl);
      }
      client.connect(
        targetWsUrl,
        {
          type: 'RECONNECT_ROOM',
          roomCode: saved.roomCode,
          seatId: saved.seatId,
          spectatorId: saved.spectatorId,
          sessionToken: saved.sessionToken,
        },
        saved
      );
    }

    const emoteTimers = emoteTimersRef.current;
    const tomatoStainTimers = tomatoTimersRef.current.stains;
    return () => {
      if (tomatoTimersRef.current.fly) window.clearTimeout(tomatoTimersRef.current.fly);
      if (tomatoTimersRef.current.hit) window.clearTimeout(tomatoTimersRef.current.hit);
      for (const t of tomatoStainTimers.values()) {
        window.clearTimeout(t);
      }
      tomatoStainTimers.clear();
      for (const t of emoteTimers.values()) {
        window.clearTimeout(t);
      }
      emoteTimers.clear();
      if (spectatorBannerTimerRef.current !== null) {
        window.clearTimeout(spectatorBannerTimerRef.current);
      }
      voice.dispose();
      voiceRef.current = null;
      client.disconnect(false);
      wsClientRef.current = null;
    };
  }, [initialInviteCode, showCustomEmoteBubble, showEmoteBubble, showSpectatorMsg]);

  // Unlock Web Audio on first user gesture so BGM starts smoothly per browser autoplay policy
  useEffect(() => {
    const handleFirstGesture = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, []);

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPromptEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallPwa = useCallback(async () => {
    if (!installPromptEvent) return;
    try {
      await installPromptEvent.prompt();
      await installPromptEvent.userChoice;
    } catch {
      // Ignore user cancellation
    } finally {
      setInstallPromptEvent(null);
    }
  }, [installPromptEvent]);

  const runUpdateCheck = useCallback(async (manual = false) => {
    if (manual) {
      setCheckingUpdate(true);
      setUpdateCheckNotice(null);
    }
    const res = await checkForAppUpdate();
    if (res.updateAvailable) {
      setUpdateInfo({
        available: true,
        version: res.latestVersion,
        dismissed: false,
      });
    } else if (manual) {
      setUpdateCheckNotice('Sudah versi terbaru');
      window.setTimeout(() => setUpdateCheckNotice(null), 3500);
    }
    if (manual) {
      setCheckingUpdate(false);
    }
  }, []);

  const handleApplyPwaUpdate = useCallback(async () => {
    setApplyingUpdate(true);
    await applyAppUpdateAndReload();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initialTimer = window.setTimeout(() => {
      void runUpdateCheck(false);
    }, 2000);
    const intervalTimer = window.setInterval(() => {
      void runUpdateCheck(false);
    }, 10 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runUpdateCheck(false);
      }
    };
    const onSwUpdate = () => {
      setUpdateInfo((prev) => ({
        available: true,
        version: prev.version || APP_VERSION,
        dismissed: false,
      }));
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(SW_UPDATE_EVENT, onSwUpdate);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(SW_UPDATE_EVENT, onSwUpdate);
    };
  }, [runUpdateCheck]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOrientation = () => {
      setIsLandscapeViewport(window.innerWidth > window.innerHeight);
    };
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
    };
  }, []);

  const handleToggleMobileOrientation = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const currentlyLandscape = window.innerWidth > window.innerHeight;
    const targetMode = currentlyLandscape ? 'portrait' : 'landscape';
    const orientationApi = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (orientation: string) => Promise<void>; unlock?: () => void })
      | undefined;

    let locked = false;
    try {
      if (targetMode === 'landscape') {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          try {
            await document.documentElement.requestFullscreen();
          } catch {
            // Standalone PWA / iOS may not require or allow fullscreen
          }
        }
        if (orientationApi?.lock) {
          await orientationApi.lock('landscape');
          locked = true;
        }
      } else {
        if (orientationApi?.lock) {
          try {
            await orientationApi.lock('portrait');
            locked = true;
          } catch {
            orientationApi.unlock?.();
          }
        } else {
          orientationApi?.unlock?.();
        }
        if (document.fullscreenElement && document.exitFullscreen) {
          try {
            await document.exitFullscreen();
            locked = true;
          } catch {
            // Ignore exit fullscreen failure
          }
        }
      }
    } catch {
      locked = false;
    }

    if (!locked) {
      setOrientationNotice(
        targetMode === 'landscape'
          ? 'Putar HP ke posisi miring (Landscape) dan aktifkan Rotasi Layar HP.'
          : 'Putar HP ke posisi tegak (Portrait) untuk kembali ke mode berdiri.'
      );
      window.setTimeout(() => setOrientationNotice(null), 3500);
    }
  }, []);

  const handleUpdateAudio = useCallback((partial: Partial<AudioSettings>) => {
    soundEngine.unlock();
    setAudioSettings(soundEngine.updateSettings(partial));
  }, []);

  const handleTestSfx = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playOpenRun();
  }, []);

  const mySeatIndex = useMemo(() => {
    if (playMode !== 'ONLINE' || !onlineRoom) return 0;
    const idx = gameState.players.findIndex((p) => p.id === onlineRoom.yourSeatId);
    return idx >= 0 ? idx : 0;
  }, [playMode, onlineRoom, gameState.players]);

  const leftSeatIndex = (mySeatIndex + 1) % 4;
  const topSeatIndex = (mySeatIndex + 2) % 4;
  const rightSeatIndex = (mySeatIndex + 3) % 4;

  const humanPlayer = gameState.players[mySeatIndex]!;
  const myPlayerId = humanPlayer.id;
  const leftBot = gameState.players[leftSeatIndex]!;
  const topBot = gameState.players[topSeatIndex]!;
  const rightBot = gameState.players[rightSeatIndex]!;

  const seatOfflineById = useMemo(() => {
    const map = new Map<string, boolean>();
    if (playMode === 'ONLINE' && onlineRoom) {
      for (const s of onlineRoom.seats) {
        map.set(s.seatId, !s.isBot && !s.connected);
      }
    }
    return map;
  }, [playMode, onlineRoom]);

  const seatAiById = useMemo(() => {
    const map = new Map<string, { active: boolean; reason: 'OFFLINE' | 'AFK' | null }>();
    if (playMode === 'ONLINE' && onlineRoom) {
      for (const s of onlineRoom.seats) {
        if (s.aiControlled) {
          map.set(s.seatId, { active: true, reason: s.aiTakeoverReason ?? null });
        }
      }
    }
    return map;
  }, [playMode, onlineRoom]);

  const myOnlineSeat = useMemo(() => {
    if (playMode !== 'ONLINE' || !onlineRoom) return null;
    return onlineRoom.seats.find((s) => s.seatId === onlineRoom.yourSeatId) ?? null;
  }, [playMode, onlineRoom]);

  const seatVoiceById = useMemo(() => {
    const map = new Map<string, { voiceMode: MicMode; isSpeaking: boolean }>();
    if (playMode === 'ONLINE' && onlineRoom) {
      for (const s of onlineRoom.seats) {
        map.set(s.seatId, {
          voiceMode: s.voiceMode ?? 'OFF',
          isSpeaking: Boolean(s.isSpeaking),
        });
      }
    }
    return map;
  }, [playMode, onlineRoom]);

  const seatAvatarById = useMemo(() => {
    const seatMap = new Map<string, AvatarId>();
    if (playMode === 'ONLINE' && onlineRoom) {
      for (const s of onlineRoom.seats) {
        if (s.avatarId) seatMap.set(s.seatId, s.avatarId);
      }
    } else if (activeProfile) {
      seatMap.set('p1', activeProfile.avatarId);
    }
    return seatMap;
  }, [playMode, onlineRoom, activeProfile]);

  const onlineSeatById = useMemo(() => {
    const map = new Map<string, OnlineRoomSnapshot['seats'][number]>();
    if (playMode === 'ONLINE' && onlineRoom) {
      for (const s of onlineRoom.seats) {
        map.set(s.seatId, s);
      }
    }
    return map;
  }, [playMode, onlineRoom]);

  const buildSeatInspectHandler = useCallback(
    (seatId: string, fallbackName: string) => {
      if (playMode !== 'ONLINE') return undefined;
      const seat = onlineSeatById.get(seatId);
      if (!seat || seat.isBot) return undefined;
      return () => {
        setInspectedPlayer({
          userId: seat.userId,
          displayName: seat.name ?? fallbackName,
          username: seat.username,
          avatarId: seat.avatarId,
          online: seat.connected,
          roomCode: onlineRoom?.roomCode ?? null,
        });
      };
    },
    [playMode, onlineSeatById, onlineRoom?.roomCode]
  );

  const isOnlineSpectator = Boolean(playMode === 'ONLINE' && onlineRoom?.isSpectator);
  const currentPlayer = gameState.players[gameState.currentTurnIndex]!;
  // During OPENING, human can open freely at any moment while bots/others are also sorting & opening!
  const isMyTurn = isOnlineSpectator
    ? false
    : gameState.phase === 'OPENING'
      ? !humanPlayer.hasOpened && !humanPlayer.isBute
      : gameState.phase === 'PLAYING' && currentPlayer.id === myPlayerId;

  // Player name lookup map
  const playerNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of gameState.players) map.set(p.id, p.name);
    return map;
  }, [gameState.players]);

  // Sorted human hand
  const sortedHand = useMemo(
    () => sortHandCards(humanPlayer.hand, sortMode),
    [humanPlayer.hand, sortMode]
  );

  // Selected card objects
  const selectedCards = useMemo(
    () => humanPlayer.hand.filter((c) => selectedIds.has(c.id)),
    [humanPlayer.hand, selectedIds]
  );

  // Neutral status line (zero spoilers / zero hints: shows error only after an invalid attempt)
  const statusMessage = useMemo<string | null>(() => {
    if (errorToast) return errorToast;
    if (gameState.phase === 'ROUND_OVER' || isDealing) return null;

    if (!isMyTurn) {
      if (gameState.phase === 'OPENING') {
        if (humanPlayer.hasOpened) {
          return 'Kamu sudah buka seri. Menunggu pemain lain…';
        }
        return 'Kamu terkena Bute di ronde ini. Menunggu pemain lain…';
      }
      return `Giliran ${currentPlayer.name}…`;
    }

    if (gameState.phase === 'OPENING') {
      return 'Fase Pembukaan: Buka Seri >= 4 kartu atau Bute.';
    }

    return 'Giliranmu: Pilih kartu untuk Turun Baru, Tempel ke meja, atau Buang Mati.';
  }, [
    errorToast,
    gameState.phase,
    isDealing,
    isMyTurn,
    humanPlayer.hasOpened,
    currentPlayer.name,
  ]);

  // Highlight newly placed or extended table meld AND animate newly placed cards naturally
  useEffect(() => {
    const prevMap = prevMeldsCardsRef.current;
    let changedId: string | null = null;
    const addedIds = new Set<string>();
    const nextMap = new Map<string, Set<string>>();

    for (const meld of gameState.tableMelds) {
      const currentIds = new Set(meld.cards.map((c) => c.id));
      nextMap.set(meld.id, currentIds);
      const prevIds = prevMap.get(meld.id);
      if (!prevIds) {
        changedId = meld.id;
      } else if (currentIds.size !== prevIds.size) {
        changedId = meld.id;
        for (const id of currentIds) {
          if (!prevIds.has(id)) addedIds.add(id);
        }
      }
    }
    prevMeldsCardsRef.current = nextMap;

    if (!changedId) return;
    setRecentMeldId(changedId);
    setNewlyAddedCardIds(addedIds);
    const t = window.setTimeout(() => {
      setRecentMeldId((curr) => (curr === changedId ? null : curr));
      setNewlyAddedCardIds(new Set());
    }, 900);
    return () => window.clearTimeout(t);
  }, [gameState.tableMelds]);

  // Trigger shuffle & deal animation automatically on 4-Bute redeal (Solo mode)
  useEffect(() => {
    if (playMode !== 'SOLO' || screen !== 'GAME') {
      prevRedealCountRef.current = gameState.redealCount;
      return;
    }
    if (gameState.redealCount > prevRedealCountRef.current) {
      prevRedealCountRef.current = gameState.redealCount;
      setIsRedealAnim(true);
      setIsDealing(true);
      setDealCycleKey((k) => k + 1);
      prevMeldsCardsRef.current = new Map();
    }
  }, [playMode, screen, gameState.redealCount]);

  // Bot AI: Simultaneous Natural Opening Phase (Solo mode only; Online bots run on server)
  useEffect(() => {
    if (playMode !== 'SOLO' || screen !== 'GAME' || isDealing || gameState.phase !== 'OPENING') {
      return;
    }

    const unresolvedBotIds = gameState.players
      .filter((p) => p.isBot && !p.hasOpened && !p.isBute)
      .map((p) => p.id);

    if (unresolvedBotIds.length === 0) return;

    // Shuffle which bot finishes first so every round feels organic
    const shuffled = [...unresolvedBotIds].sort(() => Math.random() - 0.5);
    const scale = botSpeedMs / 900;
    const timers: number[] = [];

    let cumulativeDelay = 0;
    shuffled.forEach((botId, idx) => {
      const personaPace = BOT_PERSONALITIES[botId]?.pace ?? 1;
      const baseGap = idx === 0 ? 1250 : 1150;
      const jitter = 0.78 + Math.random() * 0.44;
      cumulativeDelay += Math.max(220, Math.round(baseGap * personaPace * jitter * scale));

      const timerId = window.setTimeout(() => {
        setGameState((prev) => {
          if (prev.phase !== 'OPENING') return prev;
          const bot = prev.players.find((p) => p.id === botId);
          if (!bot || bot.hasOpened || bot.isBute) return prev;

          try {
            const decision = chooseBotOpeningMove(
              bot.hand,
              prev.soloDifficulty ?? 'MEDIUM',
              bot.botPersonaId
            );
            return decision.type === 'BUTE'
              ? declareBute(prev, bot.id)
              : submitOpeningRun(prev, bot.id, decision.cardIds, decision.startVal);
          } catch {
            return prev;
          }
        });
      }, cumulativeDelay);

      timers.push(timerId);
    });

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [
    playMode,
    screen,
    isDealing,
    gameState.phase,
    gameState.roundNumber,
    gameState.redealCount,
    botSpeedMs,
  ]);

  // Bot AI: Natural Paced Turn-by-Turn Driver in PLAYING Phase (Solo mode only)
  useEffect(() => {
    if (playMode !== 'SOLO' || screen !== 'GAME' || isDealing || gameState.phase !== 'PLAYING') {
      return;
    }
    const active = gameState.players[gameState.currentTurnIndex];
    if (!active || !active.isBot) return;

    // Pre-peek action type purely to give realistic thinking cadence (buntu takes slightly longer than a clean lay-off)
    const plannedAction = chooseBotTurnAction(
      gameState,
      active.id,
      gameState.soloDifficulty ?? 'MEDIUM',
      active.botPersonaId
    );
    const personaPace = BOT_PERSONALITIES[active.id]?.pace ?? 1;
    const actionWeight =
      plannedAction.type === 'DISCARD_DEAD'
        ? 1.32
        : plannedAction.type === 'LAY_OFF_RUN' || plannedAction.type === 'LAY_OFF_SET'
          ? 0.92
          : 1.08;
    const jitter = 0.82 + Math.random() * 0.42;
    const delayMs = Math.max(
      260,
      Math.round(botSpeedMs * personaPace * actionWeight * jitter)
    );

    const timer = window.setTimeout(() => {
      setGameState((prev) => {
        if (prev.phase !== 'PLAYING') return prev;
        const turnPlayer = prev.players[prev.currentTurnIndex];
        if (!turnPlayer || !turnPlayer.isBot) return prev;

        try {
          const action = chooseBotTurnAction(
            prev,
            turnPlayer.id,
            prev.soloDifficulty ?? 'MEDIUM',
            turnPlayer.botPersonaId
          );
          return applyTurnAction(prev, turnPlayer.id, action);
        } catch {
          return prev;
        }
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    playMode,
    screen,
    isDealing,
    gameState.phase,
    gameState.roundNumber,
    gameState.currentTurnIndex,
    gameState.moveCount,
    botSpeedMs,
  ]);

  const handleDealComplete = useCallback(() => {
    setIsDealing(false);
  }, []);

  // Stable interactive callbacks
  const notifyOnlineActivity = useCallback(() => {
    if (playModeRef.current !== 'ONLINE') return;
    const nowMs = Date.now();
    if (nowMs - lastActivitySentAtRef.current < 5000) return;
    lastActivitySentAtRef.current = nowMs;
    wsClientRef.current?.send({ type: 'PLAYER_ACTIVITY' });
  }, []);

  const handleToggleCard = useCallback((cardId: string) => {
    notifyOnlineActivity();
    setErrorToast(null);
    setPendingPlacement(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const willSelect = !next.has(cardId);
      if (willSelect) next.add(cardId);
      else next.delete(cardId);
      soundEngine.playCardSelect(willSelect);
      return next;
    });
  }, [notifyOnlineActivity]);

  const handleClearSelection = useCallback(() => {
    setErrorToast(null);
    setPendingPlacement(null);
    setSelectedIds(new Set());
    soundEngine.playCardSelect(false);
  }, []);

  // Keyboard shortcut: Escape closes open modals/drawers or clears selected cards
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (leaderboardOpen) {
          setLeaderboardOpen(false);
        } else if (rulesOpen) {
          setRulesOpen(false);
        } else if (pendingPlacement) {
          setPendingPlacement(null);
        } else {
          setSelectedIds(new Set());
          setErrorToast(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rulesOpen, leaderboardOpen, pendingPlacement]);

  const handleToggleSort = useCallback(() => {
    notifyOnlineActivity();
    soundEngine.playCardSort();
    setSortMode((prev) =>
      prev === 'DEALT' ? 'SUIT' : prev === 'SUIT' ? 'RANK' : 'DEALT'
    );
  }, [notifyOnlineActivity]);

  const runSafeEngineUpdate = useCallback(
    (fn: (prev: GameState) => GameState, onlineMsg?: ClientWsMessage) => {
      setErrorToast(null);
      setPendingPlacement(null);
      try {
        const nextState = fn(gameStateRef.current);
        if (playModeRef.current === 'ONLINE' && onlineMsg) {
          const sent = wsClientRef.current?.send(onlineMsg) ?? false;
          if (!sent) {
            throw new Error('Koneksi ke server terputus. Mencoba menyambung ulang…');
          }
          setSelectedIds(new Set());
          return;
        }
        gameStateRef.current = nextState;
        setGameState(nextState);
        setSelectedIds(new Set());
      } catch (err) {
        soundEngine.playError();
        setErrorToast(err instanceof Error ? err.message : 'Langkah tidak valid.');
      }
    },
    []
  );

  const handleSubmitOpening = useCallback(() => {
    const ids = Array.from(selectedIds);
    const placements = findValidRunPlacements(selectedCards, 4);
    if (placements.length > 1) {
      setPendingPlacement({ kind: 'OPEN_RUN', placements });
      return;
    }
    const startVal = placements[0]?.startVal;
    runSafeEngineUpdate(
      (prev) => submitOpeningRun(prev, myPlayerId, ids, startVal),
      { type: 'OPEN_RUN', cardIds: ids, startVal }
    );
  }, [selectedIds, selectedCards, myPlayerId, runSafeEngineUpdate]);

  const handleDeclareBute = useCallback(() => {
    runSafeEngineUpdate(
      (prev) => declareBute(prev, myPlayerId),
      { type: 'DECLARE_BUTE' }
    );
  }, [myPlayerId, runSafeEngineUpdate]);

  const handleSubmitNewRun = useCallback(() => {
    const ids = Array.from(selectedIds);
    const placements = findValidRunPlacements(selectedCards, 3);
    if (placements.length > 1) {
      setPendingPlacement({ kind: 'NEW_RUN', placements });
      return;
    }
    const action = {
      type: 'NEW_RUN' as const,
      cardIds: ids,
      startVal: placements[0]?.startVal,
    };
    runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
      type: 'TURN_ACTION',
      action,
    });
  }, [selectedIds, selectedCards, myPlayerId, runSafeEngineUpdate]);

  const handleSubmitNewSet = useCallback(() => {
    const ids = Array.from(selectedIds);
    const action = { type: 'NEW_SET' as const, cardIds: ids };
    runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
      type: 'TURN_ACTION',
      action,
    });
  }, [selectedIds, myPlayerId, runSafeEngineUpdate]);

  const handleAttemptLayOff = useCallback(
    (meldId: string) => {
      const ids = Array.from(selectedIds);
      const target = gameState.tableMelds.find((m) => m.id === meldId);
      if (!target) return;

      if (target.type === 'RUN') {
        const placements = findValidRunLayOffs(selectedCards, target, myPlayerId);
        if (placements.length > 1) {
          setPendingPlacement({ kind: 'LAY_OFF_RUN', meldId, placements });
          return;
        }
        const action = {
          type: 'LAY_OFF_RUN' as const,
          meldId,
          cardIds: ids,
          startVal: placements[0]?.startVal,
        };
        runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
          type: 'TURN_ACTION',
          action,
        });
      } else {
        const action = {
          type: 'LAY_OFF_SET' as const,
          meldId,
          cardIds: ids,
        };
        runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
          type: 'TURN_ACTION',
          action,
        });
      }
    },
    [selectedIds, selectedCards, gameState.tableMelds, myPlayerId, runSafeEngineUpdate]
  );

  const handleConfirmPlacement = useCallback(
    (startVal: number) => {
      if (!pendingPlacement) return;
      const ids = Array.from(selectedIds);
      if (pendingPlacement.kind === 'OPEN_RUN') {
        runSafeEngineUpdate(
          (prev) => submitOpeningRun(prev, myPlayerId, ids, startVal),
          { type: 'OPEN_RUN', cardIds: ids, startVal }
        );
      } else if (pendingPlacement.kind === 'NEW_RUN') {
        const action = { type: 'NEW_RUN' as const, cardIds: ids, startVal };
        runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
          type: 'TURN_ACTION',
          action,
        });
      } else if (pendingPlacement.kind === 'LAY_OFF_RUN' && pendingPlacement.meldId) {
        const action = {
          type: 'LAY_OFF_RUN' as const,
          meldId: pendingPlacement.meldId,
          cardIds: ids,
          startVal,
        };
        runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
          type: 'TURN_ACTION',
          action,
        });
      }
    },
    [pendingPlacement, selectedIds, myPlayerId, runSafeEngineUpdate]
  );

  const handleCancelPlacement = useCallback(() => {
    setPendingPlacement(null);
  }, []);

  const handleDiscardDead = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length !== 1) return;
    const action = { type: 'DISCARD_DEAD' as const, cardId: ids[0]! };
    runSafeEngineUpdate((prev) => applyTurnAction(prev, myPlayerId, action), {
      type: 'TURN_ACTION',
      action,
    });
  }, [selectedIds, myPlayerId, runSafeEngineUpdate]);

  const handleNextRound = useCallback(() => {
    if (playModeRef.current === 'ONLINE') {
      setErrorToast(null);
      wsClientRef.current?.send({ type: 'NEXT_ROUND' });
      return;
    }
    setSelectedIds(new Set());
    setPendingPlacement(null);
    setErrorToast(null);
    setSortMode('DEALT');
    soundEngine.playDealShuffle();
    prevMeldsCardsRef.current = new Map();
    prevRedealCountRef.current = 0;
    setIsRedealAnim(false);
    setIsDealing(true);
    setDealCycleKey((k) => k + 1);
    setGameState((prev) => startNextRound(prev));
  }, []);

  const handleCreateOnlineRoom = useCallback(() => {
    setOnlineError(null);
    soundEngine.unlock();
    const cleanName = playerName.trim() || 'Host';
    wsClientRef.current?.sendOrConnect(wsUrl, {
      type: 'CREATE_ROOM',
      playerName: cleanName,
      avatarId: activeProfile?.avatarId,
      userId: activeProfile?.userId,
      username: activeProfile?.username,
      targetScore,
      wildcardPointValue,
      botSpeedMs,
    });
  }, [
    playerName,
    activeProfile?.avatarId,
    activeProfile?.userId,
    activeProfile?.username,
    wsUrl,
    targetScore,
    wildcardPointValue,
    botSpeedMs,
  ]);

  const handleJoinOnlineRoom = useCallback(
    (roomCode: string) => {
      const code = roomCode.trim().toUpperCase();
      if (code.length < 4) {
        setOnlineError('Masukkan kode room minimal 4 karakter.');
        return;
      }
      setOnlineError(null);
      soundEngine.unlock();
      const cleanName = playerName.trim() || 'Pemain';
      wsClientRef.current?.sendOrConnect(wsUrl, {
        type: 'JOIN_ROOM',
        roomCode: code,
        playerName: cleanName,
        avatarId: activeProfile?.avatarId,
        userId: activeProfile?.userId,
        username: activeProfile?.username,
      });
    },
    [
      playerName,
      activeProfile?.avatarId,
      activeProfile?.userId,
      activeProfile?.username,
      wsUrl,
    ]
  );

  const handleStartOnlineMatch = useCallback(() => {
    setOnlineError(null);
    soundEngine.unlock();
    wsClientRef.current?.send({ type: 'START_MATCH' });
  }, []);

  const handleChangeMicMode = useCallback(async (nextMode: MicMode) => {
    soundEngine.unlock();
    voiceRef.current?.unlockAllPlayback();
    const actual = (await voiceRef.current?.setMicMode(nextMode)) ?? 'OFF';
    setMicMode(actual);
    setPttPressed(false);
    if (actual === 'OFF') {
      setIsLocalSpeaking(false);
    }
    wsClientRef.current?.send({
      type: 'VOICE_STATE',
      voiceMode: actual,
      isSpeaking: false,
    });
  }, []);

  const handlePttPress = useCallback((pressed: boolean) => {
    if (micMode !== 'PTT') return;
    soundEngine.unlock();
    voiceRef.current?.unlockAllPlayback();
    setPttPressed((prev) => {
      if (prev !== pressed) {
        soundEngine.playPttCue(pressed);
      }
      return pressed;
    });
    voiceRef.current?.setPttPressed(pressed);
  }, [micMode]);

  const handleToggleSpeaker = useCallback(() => {
    soundEngine.unlock();
    setSpeakerEnabled((prev) => {
      const next = !prev;
      voiceRef.current?.setSpeakerEnabled(next);
      if (next) {
        voiceRef.current?.unlockAllPlayback();
      }
      return next;
    });
  }, []);

  const handleSendEmote = useCallback(
    (emoteId: EmoteId) => {
      soundEngine.unlock();
      notifyOnlineActivity();
      if (playModeRef.current === 'ONLINE') {
        wsClientRef.current?.send({ type: 'SEND_EMOTE', emoteId });
        return;
      }
      showEmoteBubble(myPlayerId, emoteId);
    },
    [myPlayerId, notifyOnlineActivity, showEmoteBubble]
  );

  const handleThrowTomato = useCallback(
    (targetSeatId: 'p1' | 'p2' | 'p3' | 'p4') => {
      soundEngine.unlock();
      notifyOnlineActivity();
      setTomatoAiming(false);
      if (playModeRef.current === 'ONLINE') {
        wsClientRef.current?.send({ type: 'THROW_TOMATO', targetSeatId });
        return;
      }
      triggerTomatoThrow(myPlayerId, targetSeatId, humanPlayer.name);
    },
    [humanPlayer.name, myPlayerId, notifyOnlineActivity, triggerTomatoThrow]
  );

  const handleSendChat = useCallback(
    (rawText: string) => {
      const clean = rawText.replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!clean) return;
      soundEngine.unlock();
      soundEngine.playCardSelect(true);
      notifyOnlineActivity();
      if (playModeRef.current === 'ONLINE') {
        wsClientRef.current?.send({ type: 'SEND_CHAT', text: clean });
        return;
      }
      showCustomEmoteBubble(myPlayerId, '💬', clean, 3200);
    },
    [myPlayerId, notifyOnlineActivity, showCustomEmoteBubble]
  );

  const handleSetRoomBotMode = useCallback((botMode: RoomBotMode) => {
    soundEngine.unlock();
    wsClientRef.current?.send({ type: 'SET_ROOM_BOT_MODE', botMode });
  }, []);

  const handleSwapSpectatorSeat = useCallback(
    (spectatorId: string, targetSeatId?: 'p1' | 'p2' | 'p3' | 'p4') => {
      soundEngine.unlock();
      wsClientRef.current?.send({ type: 'SWAP_SPECTATOR_SEAT', spectatorId, targetSeatId });
    },
    []
  );

  const handleRotateLoserMatch = useCallback(() => {
    soundEngine.unlock();
    wsClientRef.current?.send({ type: 'ROTATE_LOSER_MATCH' });
  }, []);

  // Spacebar Push-to-Talk shortcut when micMode === 'PTT'
  useEffect(() => {
    if (playMode !== 'ONLINE' || screen !== 'GAME' || micMode !== 'PTT') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        handlePttPress(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        handlePttPress(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [playMode, screen, micMode, handlePttPress]);

  const handleLeaveOnlineRoom = useCallback(() => {
    voiceRef.current?.dispose();
    setMicMode('OFF');
    setPttPressed(false);
    setIsLocalSpeaking(false);
    wsClientRef.current?.leaveAndDisconnect();
    setOnlineRoom(null);
    setReconnectingOnlineSession(null);
    setOnlineError(null);
    setPlayMode('SOLO');
    setIsDealing(false);
    setScreen('HOME');
  }, []);

  const buildSoloMatch = useCallback(
    (chosenTarget: 100 | 150 | 200, chosenWildcardPoints: number) => {
      const cleanName = playerName.trim() || 'Kamu';
      const personas: [BotPersonaId, BotPersonaId, BotPersonaId] =
        soloDifficulty === 'EXTREME' ? extremeSquad : [...STANDARD_BOT_IDS];
      return createMatch({
        targetScore: chosenTarget,
        wildcardPointValue: chosenWildcardPoints,
        soloDifficulty,
        botPersonas: personas,
        playerNames: [
          cleanName,
          BOT_PERSONAS[personas[0]].seatName,
          BOT_PERSONAS[personas[1]].seatName,
          BOT_PERSONAS[personas[2]].seatName,
        ],
      });
    },
    [playerName, soloDifficulty, extremeSquad]
  );

  const handleToggleExtremePersona = useCallback((personaId: BotPersonaId) => {
    setExtremeSquad((prev) => {
      if (prev.includes(personaId)) return prev;
      const missing = EXTREME_BOT_POOL.find((id) => !prev.includes(id));
      // Swap out the 3rd slot so user smoothly chooses 3 of 4
      const next: [BotPersonaId, BotPersonaId, BotPersonaId] = [
        prev[0],
        prev[1],
        personaId,
      ];
      return missing && !next.includes(personaId) ? prev : next;
    });
  }, []);

  const handleShuffleExtremeSquad = useCallback(() => {
    setExtremeSquad(pickRandomExtremeTrio());
  }, []);

  const handleNewMatch = useCallback(
    (newTarget?: 100 | 150 | 200, newWildcardPoints?: number) => {
      if (playModeRef.current === 'ONLINE') {
        handleLeaveOnlineRoom();
        return;
      }
      wsClientRef.current?.leaveAndDisconnect();
      setOnlineRoom(null);
      setPlayMode('SOLO');
      const chosenTarget = newTarget ?? targetScore;
      const chosenWildcardPoints = newWildcardPoints ?? wildcardPointValue;
      setSelectedIds(new Set());
      setPendingPlacement(null);
      setErrorToast(null);
      setExtremeBanner(null);
      lastExtremeIdRef.current = null;
      setSortMode('DEALT');
      soundEngine.unlock();
      soundEngine.playDealShuffle();
      const fresh = buildSoloMatch(chosenTarget, chosenWildcardPoints);
      lastSoundLogIdRef.current = fresh.logs[fresh.logs.length - 1]?.id ?? null;
      prevMeldsCardsRef.current = new Map();
      prevRedealCountRef.current = 0;
      setIsRedealAnim(false);
      setIsDealing(true);
      setDealCycleKey((k) => k + 1);
      setSoloNightRecap({
        roomCode: 'SOLO',
        roundsCompleted: 0,
        participants: [],
        rotationCount: 0,
      });
      soloLastRecordedRoundRef.current = 0;
      soloLastRecordedLogRef.current = null;
      setSoloTurnStartedAt(Date.now());
      setGameState(fresh);
      setHasActiveMatch(true);
      setScreen('GAME');
    },
    [targetScore, wildcardPointValue, buildSoloMatch, handleLeaveOnlineRoom]
  );

  const handleResumeMatch = useCallback(() => {
    soundEngine.unlock();
    setScreen('GAME');
  }, []);

  const handleGoHome = useCallback(() => {
    setLeaveConfirmOpen(false);
    if (playModeRef.current === 'ONLINE') {
      handleLeaveOnlineRoom();
      return;
    }
    setIsDealing(false);
    setScreen('HOME');
  }, [handleLeaveOnlineRoom]);

  const handleAbandonSoloMatch = useCallback(() => {
    setLeaveConfirmOpen(false);
    saveSoloSession(null);
    setHasActiveMatch(false);
    setSelectedIds(new Set());
    setPendingPlacement(null);
    setErrorToast(null);
    setExtremeBanner(null);
    lastExtremeIdRef.current = null;
    setIsDealing(false);
    setSoloNightRecap({
      roomCode: 'SOLO',
      roundsCompleted: 0,
      participants: [],
      rotationCount: 0,
    });
    soloLastRecordedRoundRef.current = 0;
    soloLastRecordedLogRef.current = null;
    setGameState(buildSoloMatch(targetScore, wildcardPointValue));
    setScreen('HOME');
  }, [buildSoloMatch, targetScore, wildcardPointValue]);

  const handleChangeTargetScore = useCallback(
    (val: 100 | 150 | 200) => {
      setTargetScore(val);
      if (screen === 'GAME' && playModeRef.current === 'SOLO') {
        setSelectedIds(new Set());
        setPendingPlacement(null);
        setErrorToast(null);
        setExtremeBanner(null);
        setSortMode('DEALT');
        soundEngine.playDealShuffle();
        const fresh = buildSoloMatch(val, wildcardPointValue);
        lastSoundLogIdRef.current = fresh.logs[fresh.logs.length - 1]?.id ?? null;
        prevMeldsCardsRef.current = new Map();
        prevRedealCountRef.current = 0;
        setIsRedealAnim(false);
        setIsDealing(true);
        setDealCycleKey((k) => k + 1);
        setGameState(fresh);
      }
    },
    [screen, wildcardPointValue, buildSoloMatch]
  );

  const handleChangeWildcardPoints = useCallback(
    (val: number) => {
      const clean = Math.max(1, Math.min(100, Math.round(val) || 10));
      setWildcardPointValue(clean);
      if (screen === 'GAME' && playModeRef.current === 'SOLO') {
        setSelectedIds(new Set());
        setPendingPlacement(null);
        setErrorToast(null);
        setExtremeBanner(null);
        setSortMode('DEALT');
        soundEngine.playDealShuffle();
        const fresh = buildSoloMatch(targetScore, clean);
        lastSoundLogIdRef.current = fresh.logs[fresh.logs.length - 1]?.id ?? null;
        prevMeldsCardsRef.current = new Map();
        prevRedealCountRef.current = 0;
        setIsRedealAnim(false);
        setIsDealing(true);
        setDealCycleKey((k) => k + 1);
        setGameState(fresh);
      }
    },
    [screen, targetScore, buildSoloMatch]
  );

  const latestLog = gameState.logs[gameState.logs.length - 1];

  // Synchronized tabletop Sound FX + natural flying card toss burst for all human & bot game actions
  useEffect(() => {
    if (!latestLog) return;
    if (lastSoundLogIdRef.current === null) {
      lastSoundLogIdRef.current = latestLog.id;
      return;
    }
    if (lastSoundLogIdRef.current === latestLog.id) return;
    lastSoundLogIdRef.current = latestLog.id;

    let tossTimer: number | null = null;
    if (
      latestLog.type === 'open' ||
      latestLog.type === 'meld' ||
      latestLog.type === 'layoff' ||
      latestLog.type === 'discard'
    ) {
      setTossBurst({
        id: latestLog.id,
        playerId: latestLog.playerId,
        isDiscard: latestLog.type === 'discard',
      });
      tossTimer = window.setTimeout(() => {
        setTossBurst((curr) => (curr?.id === latestLog.id ? null : curr));
      }, 480);
    }

    switch (latestLog.type) {
      case 'open':
        soundEngine.playOpenRun();
        break;
      case 'bute':
        soundEngine.playBute();
        break;
      case 'meld':
        soundEngine.playMeld(latestLog.message.includes('Kembar'));
        break;
      case 'layoff':
        soundEngine.playLayOff();
        break;
      case 'discard':
        soundEngine.playDiscardDead();
        break;
      case 'redeal':
        soundEngine.playDealShuffle();
        break;
      case 'win':
        soundEngine.playWinFanfare();
        break;
      case 'info':
        if (latestLog.message.includes('Stalemate')) {
          soundEngine.playStalemate();
        }
        break;
    }

    return () => {
      if (tossTimer !== null) window.clearTimeout(tossTimer);
    };
  }, [latestLog]);

  // Extreme Mode: Show signature banner cleanly with a dedicated auto-dismiss timer (never cancelled by subsequent turns)
  useEffect(() => {
    const ev = gameState.lastExtremeEvent;
    if (screen !== 'GAME' || gameState.soloDifficulty !== 'EXTREME') {
      return;
    }
    if (!ev || ev.id === lastExtremeIdRef.current) return;

    lastExtremeIdRef.current = ev.id;
    setExtremeBanner(ev);
    showCustomEmoteBubble(
      ev.playerId,
      ev.emoji,
      ev.personaId === 'ikwan'
        ? 'Hueeeek! Kebanyakan Americano ☕🤢'
        : 'Ssst... Joker ke-5! 🃏',
      3600
    );
  }, [
    screen,
    gameState.soloDifficulty,
    gameState.lastExtremeEvent,
    showCustomEmoteBubble,
  ]);

  useEffect(() => {
    if (!extremeBanner) return;
    const bannerId = extremeBanner.id;
    const clearTimer = window.setTimeout(() => {
      setExtremeBanner((curr) => (curr?.id === bannerId ? null : curr));
    }, 4200);
    return () => window.clearTimeout(clearTimer);
  }, [extremeBanner]);

  // Extreme Mode: Personality table chatter bubbles (Yoga taunt, Rizky calm, Ikwan Americano hint)
  useEffect(() => {
    if (screen !== 'GAME' || gameState.soloDifficulty !== 'EXTREME') {
      return;
    }
    if (!latestLog) return;
    const actor = gameState.players.find((p) => p.id === latestLog.playerId);
    if (!actor || !actor.isBot) return;

    if (
      actor.botPersonaId === 'yoga' &&
      (latestLog.type === 'open' || latestLog.type === 'meld' || latestLog.type === 'layoff')
    ) {
      showCustomEmoteBubble(
        actor.id,
        '🗣️',
        pickYogaTaunt(latestLog.type === 'open' ? 'open' : 'pressure', gameState.moveCount),
        2500
      );
    } else if (
      actor.botPersonaId === 'rizky' &&
      (latestLog.type === 'meld' || latestLog.type === 'layoff') &&
      actor.hand.length <= 6
    ) {
      showCustomEmoteBubble(actor.id, '🧊', pickRizkyTaunt(gameState.moveCount), 2400);
    } else if (actor.botPersonaId === 'ikwan' && actor.hand.length > 0 && actor.hand.length <= 2) {
      showCustomEmoteBubble(actor.id, '☕', '...bentar lagi habis.', 2200);
    }
  }, [
    playMode,
    screen,
    gameState.soloDifficulty,
    gameState.players,
    gameState.moveCount,
    latestLog,
    showCustomEmoteBubble,
  ]);

  // Track Solo turn timer & "Aib Tongkrongan" stats automatically
  useEffect(() => {
    if (playMode !== 'SOLO' || screen !== 'GAME') return;
    setSoloTurnStartedAt(Date.now());
  }, [playMode, screen, gameState.phase, gameState.currentTurnIndex, gameState.redealCount]);

  useEffect(() => {
    if (playMode !== 'SOLO' || !latestLog) return;
    if (latestLog.id === soloLastRecordedLogRef.current) return;
    soloLastRecordedLogRef.current = latestLog.id;
    if (latestLog.type === 'layoff') {
      setSoloNightRecap((prev) => {
        const nextList = [...prev.participants];
        const idx = nextList.findIndex((p) => p.key === latestLog.playerId);
        if (idx >= 0) {
          nextList[idx] = {
            ...nextList[idx]!,
            name: latestLog.playerName,
            layoffsCount: nextList[idx]!.layoffsCount + 1,
          };
        } else {
          nextList.push({
            key: latestLog.playerId,
            name: latestLog.playerName,
            roundsPlayed: 0,
            wins: 0,
            buteCount: 0,
            tomatoesReceived: 0,
            layoffsCount: 1,
            rtCount: 0,
            bottomCount: 0,
            totalNetDelta: 0,
          });
        }
        return { ...prev, participants: nextList };
      });
    }
  }, [playMode, latestLog]);

  useEffect(() => {
    if (playMode !== 'SOLO' || gameState.phase !== 'ROUND_OVER' || !gameState.lastRoundSummary) {
      return;
    }
    const summary = gameState.lastRoundSummary;
    if (soloLastRecordedRoundRef.current === summary.roundNumber) return;
    soloLastRecordedRoundRef.current = summary.roundNumber;
    const highestNewTotal = Math.max(...summary.scores.map((sc) => sc.newTotal));
    setSoloNightRecap((prev) => {
      const nextList = [...prev.participants];
      for (const sc of summary.scores) {
        const idx = nextList.findIndex((p) => p.key === sc.playerId);
        const base =
          idx >= 0
            ? nextList[idx]!
            : {
                key: sc.playerId,
                name: sc.playerName,
                roundsPlayed: 0,
                wins: 0,
                buteCount: 0,
                tomatoesReceived: 0,
                layoffsCount: 0,
                rtCount: 0,
                bottomCount: 0,
                totalNetDelta: 0,
              };
        const updated = {
          ...base,
          name: sc.playerName,
          roundsPlayed: base.roundsPlayed + 1,
          totalNetDelta: base.totalNetDelta + sc.delta,
          wins: base.wins + (summary.winnerId === sc.playerId ? 1 : 0),
          buteCount: base.buteCount + (sc.reason === 'BUTE' ? 1 : 0),
          rtCount: base.rtCount + (summary.newlyCrownedRt?.playerId === sc.playerId ? 1 : 0),
          bottomCount:
            base.bottomCount +
            (sc.newTotal === highestNewTotal && highestNewTotal > 0 ? 1 : 0),
        };
        if (idx >= 0) nextList[idx] = updated;
        else nextList.push(updated);
      }
      return {
        ...prev,
        roundsCompleted: prev.roundsCompleted + 1,
        participants: nextList,
      };
    });
  }, [playMode, gameState.phase, gameState.lastRoundSummary]);

  // Play stamp + celebratory fanfare when a round crowns a new Ketua RT
  const lastRtCelebratedRoundRef = useRef<number | null>(null);
  useEffect(() => {
    if (gameState.phase !== 'ROUND_OVER') return;
    const summary = gameState.lastRoundSummary;
    if (!summary?.newlyCrownedRt) return;
    if (lastRtCelebratedRoundRef.current === summary.roundNumber) return;
    lastRtCelebratedRoundRef.current = summary.roundNumber;
    const timer = window.setTimeout(() => {
      soundEngine.playRtCrowned();
    }, 240);
    return () => window.clearTimeout(timer);
  }, [gameState.phase, gameState.lastRoundSummary]);

  // Persist career stats for the active local profile once per finished round
  const lastRecordedRoundKeyRef = useRef<string | null>(
    initialSoloSession?.gameState.phase === 'ROUND_OVER' && initialSoloSession.gameState.lastRoundSummary
      ? `SOLO-solo-${initialSoloSession.gameState.lastRoundSummary.roundNumber}-${initialSoloSession.gameState.lastRoundSummary.scores
          .map((s) => `${s.playerId}:${s.delta}`)
          .join(',')}`
      : null
  );

  // Persist active Solo match so closing/reopening APK returns straight to the running match
  useEffect(() => {
    if (playMode !== 'SOLO' || !hasActiveMatch) return;
    saveSoloSession({
      screen,
      playerName,
      targetScore,
      wildcardPointValue,
      botSpeedMs,
      soloDifficulty,
      extremeSquad,
      sortMode,
      gameState,
      savedAt: Date.now(),
    });
  }, [
    playMode,
    hasActiveMatch,
    screen,
    playerName,
    targetScore,
    wildcardPointValue,
    botSpeedMs,
    soloDifficulty,
    extremeSquad,
    sortMode,
    gameState,
  ]);
  useEffect(() => {
    if (gameState.phase !== 'ROUND_OVER') return;
    const summary = gameState.lastRoundSummary;
    if (!summary || !activeProfile) return;
    const key = `${playMode}-${onlineRoom?.roomCode ?? 'solo'}-${summary.roundNumber}-${summary.scores
      .map((s) => `${s.playerId}:${s.delta}`)
      .join(',')}`;
    if (lastRecordedRoundKeyRef.current === key) return;
    lastRecordedRoundKeyRef.current = key;
    setProfileState((prev) =>
      recordRoundOutcomeForActiveProfile(prev, summary, myPlayerId, playMode)
    );
  }, [gameState.phase, gameState.lastRoundSummary, activeProfile, playMode, onlineRoom?.roomCode, myPlayerId]);

  const syncProfileToServer = useCallback(
    (
      profile: PlayerProfile,
      options?: {
        clearPin?: boolean;
        includeSecrets?: boolean;
      }
    ) => {
      if (!wsClientRef.current || wsStatus !== 'CONNECTED') return;
      wsClientRef.current.send({
        type: 'REGISTER_PROFILE',
        userId: profile.userId,
        displayName: profile.displayName,
        username: profile.username,
        avatarId: profile.avatarId,
        winRate: getProfileWinRate(profile.stats),
        roundsPlayed: profile.stats.roundsPlayed,
      });
      wsClientRef.current.send({
        type: 'SYNC_ACCOUNT',
        userId: profile.userId,
        username: profile.username,
        displayName: profile.displayName,
        avatarId: profile.avatarId,
        bio: profile.bio,
        stats: profile.stats,
        soloPeriodic: profile.soloPeriodic,
        friends: profile.friends,
        pin: options?.includeSecrets ? profile.pin : undefined,
        clearPin: options?.clearPin,
        recoveryQuestion: options?.includeSecrets ? profile.recoveryQuestion : undefined,
        recoveryAnswer: options?.includeSecrets ? profile.recoveryAnswer : undefined,
      });
    },
    [wsStatus]
  );

  const handleFetchGlobalLeaderboard = useCallback(
    async (period: LeaderboardPeriod): Promise<LeaderboardResponsePayload> => {
      const syncSnapshot = activeProfile
        ? {
            userId: activeProfile.userId,
            username: activeProfile.username,
            displayName: activeProfile.displayName,
            avatarId: activeProfile.avatarId,
            bio: activeProfile.bio,
            stats: activeProfile.stats,
            friends: activeProfile.friends,
            soloPeriodic: activeProfile.soloPeriodic,
          }
        : undefined;

      if (wsClientRef.current && wsStatus === 'CONNECTED') {
        return new Promise((resolve, reject) => {
          const timer = window.setTimeout(() => {
            if (leaderboardPendingRef.current) {
              leaderboardPendingRef.current = null;
            }
            reject(new Error('Permintaan leaderboard melebihi batas waktu.'));
          }, 4500);

          leaderboardPendingRef.current = (payload) => {
            window.clearTimeout(timer);
            resolve(payload);
          };

          const sent = wsClientRef.current?.send({
            type: 'GET_LEADERBOARD',
            period,
            viewerUserId: activeProfile?.userId,
            syncSnapshot,
          });
          if (!sent) {
            window.clearTimeout(timer);
            leaderboardPendingRef.current = null;
            reject(new Error('Koneksi server belum siap.'));
          }
        });
      }

      const res = await sendOneShotWsRequest(wsUrl, {
        type: 'GET_LEADERBOARD',
        period,
        viewerUserId: activeProfile?.userId,
        syncSnapshot,
      });
      if (res.type !== 'LEADERBOARD_RESULT') {
        throw new Error('Respon leaderboard tidak valid.');
      }
      return res.leaderboard;
    },
    [activeProfile, wsStatus, wsUrl]
  );

  const handleCreateProfileAccount = useCallback(
    (input: {
      username: string;
      displayName: string;
      avatarId: AvatarId;
      bio?: string;
      pin?: string;
      recoveryQuestion?: string;
      recoveryAnswer?: string;
    }) => {
      const { nextState, profile } = createAccount(profileState, input);
      setProfileState(nextState);
      setPlayerName(profile.displayName);
      syncProfileToServer(profile, { includeSecrets: true });
    },
    [profileState, syncProfileToServer]
  );

  const handleLoginProfileAccount = useCallback(
    (profileId: string, pinAttempt?: string) => {
      const nextState = loginAccount(profileState, profileId, pinAttempt);
      setProfileState(nextState);
      const logged = getActiveProfile(nextState);
      if (logged) setPlayerName(logged.displayName);
    },
    [profileState]
  );

  const handleLogoutProfileAccount = useCallback(() => {
    setProfileState((prev) => logoutToGuest(prev));
    setPlayerName('Kamu');
  }, []);

  const handleUpdateProfileAccount = useCallback(
    (patch: {
      displayName?: string;
      avatarId?: AvatarId;
      bio?: string;
      pin?: string;
      clearPin?: boolean;
      recoveryQuestion?: string;
      recoveryAnswer?: string;
    }) => {
      const nextState = updateActiveProfile(profileState, patch);
      setProfileState(nextState);
      const updated = getActiveProfile(nextState);
      if (updated) {
        setPlayerName(updated.displayName);
        syncProfileToServer(updated, {
          clearPin: patch.clearPin,
          includeSecrets: true,
        });
      }
    },
    [profileState, syncProfileToServer]
  );

  const handleResetLocalPin = useCallback(
    (profileId: string, answerAttempt: string, newPin?: string) => {
      const nextState = resetPinWithRecovery(profileState, profileId, answerAttempt, newPin);
      setProfileState(nextState);
      const updated = getActiveProfile(nextState);
      if (updated) {
        setPlayerName(updated.displayName);
        syncProfileToServer(updated, {
          clearPin: !newPin,
          includeSecrets: true,
        });
      }
    },
    [profileState, syncProfileToServer]
  );

  const handleCheckServerRecovery = useCallback(
    async (identifier: string) => {
      const res = await sendOneShotWsRequest(wsUrl, {
        type: 'CHECK_RECOVERY_QUESTION',
        identifier,
      });
      if (res.type !== 'RECOVERY_QUESTION_RESULT') {
        throw new Error('Respon pemeriksaan akun tidak dikenali.');
      }
      return {
        found: res.found,
        userId: res.userId,
        username: res.username,
        displayName: res.displayName,
        recoveryQuestion: res.recoveryQuestion,
        hasPin: res.hasPin,
      };
    },
    [wsUrl]
  );

  const handleRecoverServerAccount = useCallback(
    async (params: {
      identifier: string;
      method: 'PIN' | 'RECOVERY';
      secret: string;
      newPin?: string;
    }) => {
      const res = await sendOneShotWsRequest(wsUrl, {
        type: 'RECOVER_ACCOUNT',
        identifier: params.identifier,
        method: params.method,
        secret: params.secret,
        newPin: params.newPin,
      });
      if (res.type !== 'ACCOUNT_RECOVERED') {
        throw new Error('Respon pemulihan akun tidak dikenali.');
      }
      const { nextState, profile } = mergeRecoveredServerProfile(profileState, {
        ...res.profile,
        newPin: params.method === 'PIN' ? params.secret : params.newPin,
        recoveryAnswer: params.method === 'RECOVERY' ? params.secret : undefined,
      });
      setProfileState(nextState);
      setPlayerName(profile.displayName);
    },
    [wsUrl, profileState]
  );

  const handleDeleteProfileAccount = useCallback(
    (profileId: string) => {
      setProfileState((prev) => deleteAccount(prev, profileId));
    },
    []
  );

  const handleImportProfileCode = useCallback(
    (code: string) => {
      const { nextState, profile } = importProfileCode(profileState, code);
      setProfileState(nextState);
      setPlayerName(profile.displayName);
    },
    [profileState]
  );

  const executeFriendWsRequest = useCallback(
    async (
      payload: ClientWsMessage
    ): Promise<Extract<ServerWsMessage, { type: 'FRIEND_STATE' }>> => {
      if (wsClientRef.current && wsStatus === 'CONNECTED') {
        return new Promise((resolve, reject) => {
          const timer = window.setTimeout(() => {
            if (friendPendingRef.current) {
              friendPendingRef.current = null;
            }
            reject(new Error('Permintaan teman melebihi batas waktu.'));
          }, 4500);

          friendPendingRef.current = {
            resolve: (res) => {
              window.clearTimeout(timer);
              resolve(res);
            },
            reject: (err) => {
              window.clearTimeout(timer);
              reject(err);
            },
          };

          const sent = wsClientRef.current?.send(payload);
          if (!sent) {
            window.clearTimeout(timer);
            friendPendingRef.current = null;
            reject(new Error('Koneksi server belum siap.'));
          }
        });
      }

      const res = await sendOneShotWsRequest(wsUrl, payload);
      if (res.type !== 'FRIEND_STATE') {
        throw new Error('Respon server pertemanan tidak valid.');
      }
      setProfileState((prev) => applyServerFriendState(prev, res.userId, res));
      if (res.friendsDirectory && res.friendsDirectory.length > 0) {
        setFriendLiveMap((prev) => {
          const next = new Map(prev);
          for (const entry of res.friendsDirectory!) next.set(entry.userId, entry);
          return next;
        });
      }
      return res;
    },
    [wsStatus, wsUrl]
  );

  const handleSendFriendRequest = useCallback(
    async (targetIdentifier: string): Promise<string> => {
      if (!activeProfile) {
        throw new Error('Masuk atau buat akun terlebih dahulu.');
      }
      const res = await executeFriendWsRequest({
        type: 'SEND_FRIEND_REQUEST',
        fromUserId: activeProfile.userId,
        targetIdentifier,
        senderSnapshot: {
          userId: activeProfile.userId,
          username: activeProfile.username,
          displayName: activeProfile.displayName,
          avatarId: activeProfile.avatarId,
          bio: activeProfile.bio,
          stats: activeProfile.stats,
        },
      });
      return res.notice ?? 'Permintaan berteman dikirim!';
    },
    [activeProfile, executeFriendWsRequest]
  );

  const handleRespondFriendRequest = useCallback(
    async (requesterUserId: string, accept: boolean): Promise<string> => {
      if (!activeProfile) {
        throw new Error('Masuk atau buat akun terlebih dahulu.');
      }
      const res = await executeFriendWsRequest({
        type: 'RESPOND_FRIEND_REQUEST',
        userId: activeProfile.userId,
        requesterUserId,
        accept,
      });
      return res.notice ?? (accept ? 'Permintaan diterima!' : 'Permintaan ditolak.');
    },
    [activeProfile, executeFriendWsRequest]
  );

  const handleCancelFriendRequest = useCallback(
    async (targetUserId: string): Promise<string> => {
      if (!activeProfile) {
        throw new Error('Masuk atau buat akun terlebih dahulu.');
      }
      const res = await executeFriendWsRequest({
        type: 'CANCEL_FRIEND_REQUEST',
        userId: activeProfile.userId,
        targetUserId,
      });
      return res.notice ?? 'Permintaan dibatalkan.';
    },
    [activeProfile, executeFriendWsRequest]
  );

  const handleRemoveFriend = useCallback(
    async (userId: string) => {
      setProfileState((prev) => removeFriendFromActiveProfile(prev, userId));
      if (!activeProfile) return;
      try {
        await executeFriendWsRequest({
          type: 'REMOVE_FRIEND',
          userId: activeProfile.userId,
          friendUserId: userId,
        });
      } catch {
        // Already removed locally if offline
      }
    },
    [activeProfile, executeFriendWsRequest]
  );

  const openProfileModal = useCallback(
    (tab?: 'ACCOUNT' | 'FRIENDS' | 'CREATE' | 'SWITCH', prefillFriend?: string) => {
      if (tab) {
        const nonce = ++profileActionNonceRef.current;
        setProfileTabRequest({ tab, nonce });
      }
      if (prefillFriend) {
        const nonce = ++profileActionNonceRef.current;
        setFriendPrefillRequest({ value: prefillFriend, nonce });
      }
      setProfileOpen(true);
    },
    []
  );

  // Strip one-time ?addfriend= params from the URL bar so reloads/PWA shortcuts always land cleanly on Beranda
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('addfriend')) return;
      for (const key of ['addfriend', 'name', 'av', 'wr', 'rp']) {
        url.searchParams.delete(key);
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignore history replace errors on restricted environments
    }
  }, []);

  const handleInspectPlayerProfile = useCallback(
    async (identifier: string): Promise<PublicPlayerDirectoryEntry | null> => {
      const res = await sendOneShotWsRequest(wsUrl, {
        type: 'LOOKUP_PLAYER',
        userId: identifier,
      });
      if (res.type !== 'LOOKUP_RESULT') {
        throw new Error('Respon profil pemain tidak valid.');
      }
      if (res.player) {
        const found = res.player;
        setFriendLiveMap((prev) => {
          const next = new Map(prev);
          next.set(found.userId, found);
          return next;
        });
        setProfileState((prev) => syncFriendsSnapshot(prev, [found]));
      }
      return res.player;
    },
    [wsUrl]
  );

  const handleRefreshFriendsStatus = useCallback(async () => {
    const current = activeProfileRef.current;
    if (!current) return;
    try {
      await executeFriendWsRequest({
        type: 'GET_FRIEND_STATE',
        userId: current.userId,
      });
    } catch {
      // Ignore silent background fetch failure when playing offline
    }
    if (wsStatus === 'CONNECTED' && current.friends.length > 0) {
      wsClientRef.current?.send({
        type: 'GET_FRIENDS_STATUS',
        userIds: current.friends.map((f) => f.userId),
      });
    }
  }, [wsStatus, executeFriendWsRequest]);

  // Auto-pull latest friend requests & confirmed friends once when Profile Modal opens (no loop)
  useEffect(() => {
    if (profileOpen && activeProfile?.userId) {
      void handleRefreshFriendsStatus();
    }
  }, [profileOpen, activeProfile?.userId, handleRefreshFriendsStatus]);

  const handleInviteFriendToRoom = useCallback(
    (targetUserId: string) => {
      if (!onlineRoom || onlineRoom.status !== 'LOBBY') return;
      wsClientRef.current?.send({
        type: 'INVITE_FRIEND_TO_ROOM',
        targetUserId,
        roomCode: onlineRoom.roomCode,
      });
    },
    [onlineRoom]
  );

  const handleJoinFriendRoom = useCallback(
    (roomCode: string) => {
      setIncomingFriendInvite(null);
      setProfileOpen(false);
      setLobbyTab('ONLINE');
      handleJoinOnlineRoom(roomCode);
    },
    [handleJoinOnlineRoom]
  );

  const handleAdminListAccounts = useCallback(
    async (
      adminKey: string,
      query?: string
    ): Promise<{
      totalAccounts: number;
      accounts: AdminAccountSummary[];
      rawExportJson: string;
    }> => {
      const res = await sendOneShotWsRequest(wsUrl, {
        type: 'ADMIN_LIST_ACCOUNTS',
        adminKey,
        requesterUserId: activeProfile?.userId,
        query,
      });
      if (res.type !== 'ADMIN_ACCOUNTS_RESULT') {
        throw new Error('Respon daftar akun server tidak valid.');
      }
      return {
        totalAccounts: res.totalAccounts,
        accounts: res.accounts,
        rawExportJson: res.rawExportJson,
      };
    },
    [wsUrl, activeProfile?.userId]
  );

  const handleAdminResetPin = useCallback(
    async (
      adminKey: string,
      targetIdentifier: string,
      newPin?: string
    ): Promise<{ userId: string; username: string; displayName: string; cleared: boolean }> => {
      const res = await sendOneShotWsRequest(wsUrl, {
        type: 'ADMIN_RESET_ACCOUNT_PIN',
        adminKey,
        requesterUserId: activeProfile?.userId,
        targetIdentifier,
        newPin,
      });
      if (res.type !== 'ADMIN_PIN_RESET_RESULT') {
        throw new Error('Respon reset PIN server tidak valid.');
      }
      return {
        userId: res.userId,
        username: res.username,
        displayName: res.displayName,
        cleared: res.cleared,
      };
    },
    [wsUrl, activeProfile?.userId]
  );

  // Auto-connect lightweight Online Presence when user is logged in & browsing Main Online tab so friends see them Online & can invite them!
  useEffect(() => {
    if (screen !== 'HOME' || lobbyTab !== 'ONLINE') {
      presenceAttemptKeyRef.current = null;
      return;
    }
    if (
      !activeProfile ||
      onlineRoom ||
      reconnectingOnlineSession ||
      wsStatus !== 'DISCONNECTED' ||
      wsClientRef.current?.getCredentials() ||
      loadSavedOnlineSession()
    ) {
      return;
    }

    const attemptKey = `${activeProfile.userId}|${wsUrl}`;
    if (presenceAttemptKeyRef.current === attemptKey) return;
    presenceAttemptKeyRef.current = attemptKey;

    wsClientRef.current?.connect(wsUrl, {
      type: 'REGISTER_PROFILE',
      userId: activeProfile.userId,
      displayName: activeProfile.displayName,
      username: activeProfile.username,
      avatarId: activeProfile.avatarId,
      winRate: getProfileWinRate(activeProfile.stats),
      roundsPlayed: activeProfile.stats.roundsPlayed,
    });
  }, [
    screen,
    lobbyTab,
    activeProfile,
    onlineRoom,
    reconnectingOnlineSession,
    wsStatus,
    wsUrl,
  ]);

  // Sync active profile presence & backup to WebSocket server whenever connected or profile changes
  const lastServerSyncKeyRef = useRef<string>('');
  useEffect(() => {
    if (wsStatus !== 'CONNECTED' || !activeProfile) {
      lastServerSyncKeyRef.current = '';
      return;
    }
    const syncKey = JSON.stringify({
      userId: activeProfile.userId,
      username: activeProfile.username,
      displayName: activeProfile.displayName,
      avatarId: activeProfile.avatarId,
      bio: activeProfile.bio,
      stats: activeProfile.stats,
      soloPeriodic: activeProfile.soloPeriodic,
      friendsCount: activeProfile.friends.length,
      pin: activeProfile.pin ?? '',
      recoveryQuestion: activeProfile.recoveryQuestion ?? '',
      roomCode: onlineRoom?.roomCode ?? '',
      roomStatus: onlineRoom?.status ?? '',
    });
    if (lastServerSyncKeyRef.current === syncKey) return;
    lastServerSyncKeyRef.current = syncKey;

    syncProfileToServer(activeProfile, { includeSecrets: true });
    if (activeProfile.friends.length > 0) {
      wsClientRef.current?.send({
        type: 'GET_FRIENDS_STATUS',
        userIds: activeProfile.friends.map((f) => f.userId),
      });
    }
  }, [wsStatus, activeProfile, onlineRoom?.roomCode, onlineRoom?.status, syncProfileToServer]);

  // Keep live Online friend dots fresh while in Online Lobby or viewing Profile
  const friendIdsKey = activeProfile?.friends.map((f) => f.userId).join(',') ?? '';
  useEffect(() => {
    if (
      wsStatus !== 'CONNECTED' ||
      !activeProfile?.userId ||
      !friendIdsKey ||
      screen !== 'HOME' ||
      (lobbyTab !== 'ONLINE' && !profileOpen)
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const current = activeProfileRef.current;
      if (!current || current.friends.length === 0) return;
      wsClientRef.current?.send({
        type: 'GET_FRIENDS_STATUS',
        userIds: current.friends.map((f) => f.userId),
      });
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [wsStatus, activeProfile?.userId, friendIdsKey, screen, lobbyTab, profileOpen]);

  if (screen === 'HOME' && reconnectingOnlineSession?.inGame && !onlineRoom) {
    return (
      <div
        data-testid="online-reconnecting-screen"
        className="min-h-[100dvh] w-full tabletop-felt flex items-center justify-center p-4 text-[#f2ece0]"
      >
        <div className="w-full max-w-sm rounded-2xl border border-[#785c3a] bg-[#1a110c]/95 p-5 shadow-2xl space-y-4 text-center">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#124232] border border-[#c69032] font-display font-extrabold text-sm text-[#f2ece0] mx-auto">
            NB
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-extrabold text-[#f2ece0]">
              Menyambung Kembali ke Meja
            </h1>
            <p className="text-xs text-[#dfd1b5]">
              Memulihkan sesi Room{' '}
              <strong className="font-mono-num text-[#e7cf9e]">
                {reconnectingOnlineSession.roomCode}
              </strong>{' '}
              ({wsStatus === 'CONNECTING' ? 'menghubungkan server…' : 'mencoba ulang koneksi…'})
            </p>
          </div>
          {onlineError ? (
            <p className="rounded-lg border border-[#a84c42] bg-[#361715] px-3 py-2 text-xs text-[#f0b4ae]">
              {onlineError}
            </p>
          ) : null}
          <button
            type="button"
            data-testid="cancel-reconnect-btn"
            onClick={handleLeaveOnlineRoom}
            className="w-full min-h-[44px] rounded-xl border border-[#785c3a] bg-[#261912] px-4 py-2.5 text-xs font-bold text-[#ede5d4] hover:bg-[#332219] cursor-pointer"
          >
            Batal &amp; Kembali ke Beranda
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'HOME') {
    return (
      <>
        <HomeScreen
          lobbyTab={lobbyTab}
          onChangeLobbyTab={setLobbyTab}
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          targetScore={targetScore}
          onChangeTargetScore={setTargetScore}
          wildcardPointValue={wildcardPointValue}
          onChangeWildcardPoints={handleChangeWildcardPoints}
          botSpeedMs={botSpeedMs}
          onChangeBotSpeed={setBotSpeedMs}
          soloDifficulty={soloDifficulty}
          onChangeSoloDifficulty={setSoloDifficulty}
          extremeSquad={extremeSquad}
          onToggleExtremePersona={handleToggleExtremePersona}
          onShuffleExtremeSquad={handleShuffleExtremeSquad}
          audioSettings={audioSettings}
          onUpdateAudio={handleUpdateAudio}
          hasActiveMatch={hasActiveMatch && playMode === 'SOLO'}
          activeRoundNumber={gameState.roundNumber}
          onStartNewMatch={() => handleNewMatch()}
          onResumeMatch={handleResumeMatch}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
          onOpenRules={() => setRulesOpen(true)}
          activeProfile={activeProfile}
          onOpenProfile={() => openProfileModal(activeProfile ? 'ACCOUNT' : undefined)}
          onOpenFriends={() => openProfileModal('FRIENDS')}
          isLandscapeViewport={isLandscapeViewport}
          onToggleOrientation={handleToggleMobileOrientation}
          canInstallApp={Boolean(installPromptEvent)}
          onInstallApp={handleInstallPwa}
          appVersion={APP_VERSION}
          updateAvailable={updateInfo.available}
          checkingUpdate={checkingUpdate}
          updateCheckNotice={updateCheckNotice}
          onCheckUpdate={() => void runUpdateCheck(true)}
          wsUrl={wsUrl}
          onChangeWsUrl={setWsUrl}
          wsStatus={wsStatus}
          onlineError={onlineError}
          onlineRoom={onlineRoom}
          initialJoinCode={initialInviteCode}
          friendLiveMap={friendLiveMap}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onJoinOnlineRoom={handleJoinOnlineRoom}
          onStartOnlineMatch={handleStartOnlineMatch}
          onLeaveOnlineRoom={handleLeaveOnlineRoom}
          onInviteFriend={handleInviteFriendToRoom}
          onRefreshFriends={() => void handleRefreshFriendsStatus()}
          onSendFriendRequest={handleSendFriendRequest}
          onRespondFriendRequest={handleRespondFriendRequest}
          onViewPlayerProfile={(target) => setInspectedPlayer(target)}
          onSetRoomBotMode={handleSetRoomBotMode}
          onSwapSpectatorSeat={handleSwapSpectatorSeat}
        />

        <LeaderboardModal
          isOpen={leaderboardOpen}
          onClose={() => setLeaderboardOpen(false)}
          state={gameState}
          initialTab="GLOBAL"
          wsStatus={wsStatus}
          activeProfile={activeProfile}
          localProfiles={profileState.profiles}
          onOpenProfile={() => openProfileModal(activeProfile ? 'ACCOUNT' : undefined)}
          onFetchGlobalLeaderboard={handleFetchGlobalLeaderboard}
        />

        <RulesDrawer
          isOpen={rulesOpen}
          onClose={() => setRulesOpen(false)}
          targetScore={targetScore}
          onChangeTargetScore={handleChangeTargetScore}
          wildcardPointValue={wildcardPointValue}
          onChangeWildcardPoints={handleChangeWildcardPoints}
          botSpeedMs={botSpeedMs}
          onChangeBotSpeed={setBotSpeedMs}
          audioSettings={audioSettings}
          onUpdateAudio={handleUpdateAudio}
          onTestSfx={handleTestSfx}
          onRestartMatch={() => handleNewMatch()}
          isGameActive={false}
          isLandscapeViewport={isLandscapeViewport}
          onToggleOrientation={handleToggleMobileOrientation}
          canInstallApp={Boolean(installPromptEvent)}
          onInstallApp={handleInstallPwa}
        />

        <ProfileModal
          isOpen={profileOpen}
          onClose={() => setProfileOpen(false)}
          profileState={profileState}
          activeProfile={activeProfile}
          wsStatus={wsStatus}
          onlineLobbyRoomCode={
            onlineRoom && onlineRoom.status === 'LOBBY' ? onlineRoom.roomCode : null
          }
          friendLiveMap={friendLiveMap}
          requestedTab={profileTabRequest}
          prefillFriendInput={friendPrefillRequest}
          onCreateAccount={handleCreateProfileAccount}
          onLoginAccount={handleLoginProfileAccount}
          onLogoutAccount={handleLogoutProfileAccount}
          onUpdateProfile={handleUpdateProfileAccount}
          onResetLocalPin={handleResetLocalPin}
          onCheckServerRecovery={handleCheckServerRecovery}
          onRecoverServerAccount={handleRecoverServerAccount}
          onDeleteAccount={handleDeleteProfileAccount}
          onImportCode={handleImportProfileCode}
          onSendFriendRequest={handleSendFriendRequest}
          onRespondFriendRequest={handleRespondFriendRequest}
          onCancelFriendRequest={handleCancelFriendRequest}
          onRemoveFriend={(uid) => void handleRemoveFriend(uid)}
          onRefreshFriendsStatus={() => void handleRefreshFriendsStatus()}
          onInviteFriend={handleInviteFriendToRoom}
          onJoinFriendRoom={handleJoinFriendRoom}
          onViewPlayerProfile={(target) => setInspectedPlayer(target)}
          onAdminListAccounts={handleAdminListAccounts}
          onAdminResetPin={handleAdminResetPin}
        />

        <FriendProfileModal
          target={inspectedPlayer}
          onClose={() => setInspectedPlayer(null)}
          activeProfile={activeProfile}
          onlineLobbyRoomCode={
            onlineRoom && onlineRoom.status === 'LOBBY' ? onlineRoom.roomCode : null
          }
          onInspectPlayer={handleInspectPlayerProfile}
          onSendFriendRequest={handleSendFriendRequest}
          onRespondFriendRequest={handleRespondFriendRequest}
          onCancelFriendRequest={handleCancelFriendRequest}
          onRemoveFriend={(uid) => void handleRemoveFriend(uid)}
          onInviteFriend={handleInviteFriendToRoom}
          onJoinFriendRoom={handleJoinFriendRoom}
        />

        <UpdateBanner
          visible={updateInfo.available && !updateInfo.dismissed}
          latestVersion={updateInfo.version}
          applying={applyingUpdate}
          onApplyUpdate={() => void handleApplyPwaUpdate()}
          onDismiss={() => setUpdateInfo((prev) => ({ ...prev, dismissed: true }))}
        />

        {orientationNotice ? (
          <div
            role="status"
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] rounded-xl border border-[#c69032] bg-[#1b110c] px-4 py-2.5 text-xs font-semibold text-[#f2ece0] shadow-2xl"
          >
            {orientationNotice}
          </div>
        ) : null}

        {incomingFriendInvite ? (
          <div
            role="status"
            data-testid="incoming-room-invite-banner"
            className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-[60] sm:max-w-sm rounded-xl border-2 border-[#c69032] bg-[#1b110c] p-3.5 text-xs text-[#f2ece0] shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <strong className="block text-[#e7cf9e] truncate">
                Undangan Mabar dari {incomingFriendInvite.fromName}
              </strong>
              <span className="text-[#c7bfb0]">
                Room <strong className="font-mono-num text-[#f2ece0]">{incomingFriendInvite.roomCode}</strong> siap dimulai!
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="accept-room-invite-btn"
                onClick={() => handleJoinFriendRoom(incomingFriendInvite.roomCode)}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#e0a42b] px-3.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer"
              >
                Gabung
              </button>
              <button
                type="button"
                data-testid="dismiss-room-invite-btn"
                onClick={() => setIncomingFriendInvite(null)}
                aria-label="Tutup undangan"
                className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg border border-[#785c3a] text-[#c7bfb0] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}

        {pendingFriendLink &&
        !profileOpen &&
        parsedPendingFriend?.userId &&
        parsedPendingFriend.userId !== activeProfile?.userId ? (
          <div
            role="status"
            data-testid="pending-friend-link-banner"
            className="fixed bottom-4 left-3 right-3 sm:left-4 sm:right-auto z-[55] sm:max-w-sm rounded-xl border-2 border-[#c69032] bg-[#1b110c] p-3.5 text-xs text-[#f2ece0] shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <strong className="block text-[#e7cf9e] truncate">
                Ajakan Pertemanan: {parsedPendingFriend.displayName || parsedPendingFriend.userId}
              </strong>
              <span className="text-[#c7bfb0]">
                ID <strong className="font-mono-num text-[#f2ece0]">{parsedPendingFriend.userId}</strong> siap ditambahkan di tab Teman.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="open-pending-friend-btn"
                onClick={() => {
                  const link = pendingFriendLink;
                  setPendingFriendLink('');
                  openProfileModal('FRIENDS', link);
                }}
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#e0a42b] px-3.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer"
              >
                Buka
              </button>
              <button
                type="button"
                data-testid="dismiss-pending-friend-btn"
                onClick={() => setPendingFriendLink('')}
                aria-label="Tutup ajakan teman"
                className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg border border-[#785c3a] text-[#c7bfb0] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className="min-h-[100dvh] md:h-[100dvh] compact-land:!h-[100dvh] compact-land:!overflow-hidden w-full overflow-x-hidden md:overflow-hidden flex flex-col tabletop-felt">
      {/* TOP TABLETOP HEADER */}
      <header className="wood-bezel border-b border-[#785c3a] safe-pt safe-px px-1.5 sm:px-3 py-1.5 md:px-5 md:py-2 compact-land:!px-2.5 compact-land:!py-0.5 compact-land:!gap-1.5 flex flex-nowrap items-center justify-between gap-1 md:gap-3 shrink-0">
        <div className="flex items-center gap-2 shrink-0 min-w-0">
          <span className="hidden sm:inline-flex compact-land:hidden h-8 w-8 items-center justify-center rounded-lg bg-[#124232] border border-[#c69032] font-display font-extrabold text-sm text-[#f2ece0]">
            NB
          </span>
          <div className="compact-land:flex compact-land:items-center compact-land:gap-1.5 min-w-0">
            <h1 className="font-display font-extrabold text-sm md:text-lg compact-land:text-xs leading-none tracking-tight text-[#f2ece0]">
              NGEBOK
            </h1>
            <p className="text-[10px] md:text-[11px] compact-land:text-[10px] text-[#dfd1b5] font-medium mt-0.5 compact-land:mt-0 flex items-center gap-1 whitespace-nowrap">
              <span className="hidden sm:inline compact-land:!hidden">
                Ronde {gameState.roundNumber}
                {gameState.redealCount > 0 ? ` (Ulang #${gameState.redealCount})` : ''} •{' '}
                {gameState.phase === 'OPENING'
                  ? 'Pembukaan'
                  : gameState.phase === 'PLAYING'
                    ? 'Giliran'
                    : 'Selesai'}
              </span>
              <span className="sm:hidden compact-land:!inline text-[#e7cf9e]">
                R{gameState.roundNumber}•
                {gameState.phase === 'OPENING'
                  ? 'Buka'
                  : gameState.phase === 'PLAYING'
                    ? 'Main'
                    : 'Akhir'}
              </span>
              {playMode === 'ONLINE' && onlineRoom ? (
                <span
                  data-testid="online-room-badge"
                  className="inline-flex items-center gap-1 rounded bg-[#123d2d] border border-[#529274] px-1.5 py-0.5 compact-land:py-0 text-[10px] font-mono-num font-bold text-[#c6dfd0]"
                >
                  <Radio className="w-2.5 h-2.5 text-[#c69032]" aria-hidden="true" />
                  {wsStatus === 'CONNECTED' ? onlineRoom.roomCode : 'Reconnecting…'}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        {/* CENTER: POH INDICATOR + TARGET RT PILL */}
        <div
          data-testid="poh-indicator"
          className="flex items-center gap-2 md:gap-3 compact-land:!gap-1.5 rounded-lg bg-[#140d09] border border-[#785c3a] px-2 py-1 md:px-3 md:py-1.5 compact-land:!px-2 compact-land:!py-0.5 min-w-0 shrink-0"
        >
          <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
            <div className="hidden lg:flex compact-land:!hidden relative items-center shrink-0">
              <div
                className="w-6 h-9 md:w-7 md:h-10 rounded border border-[#cfc6b4]/40 card-back-pattern shadow"
                title="24 kartu sisa tertutup (tanpa cangkul)"
                aria-hidden="true"
              />
              <div className="-ml-3 rotate-6">
                <PlayingCard card={gameState.pohIndicatorCard} size="xs" />
              </div>
            </div>
            <span
              aria-hidden="true"
              className="lg:hidden compact-land:!inline-flex items-center justify-center rounded border border-[#c69032] bg-[#f7f1e3] px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold leading-none text-[#161b22] shrink-0"
            >
              POH {gameState.currentPohRank}
            </span>
            <div className="hidden lg:block compact-land:!block pl-0.5 compact-land:pl-0 min-w-0">
              <div className="text-[10px] md:text-[11px] compact-land:hidden text-[#d4a03f] font-bold tracking-wide">
                POH RONDE INI
              </div>
              <p className="text-[11px] md:text-xs compact-land:text-[10px] text-[#ede5d4] leading-tight mt-0.5 compact-land:mt-0 truncate">
                <span className="hidden compact-land:inline text-[#d4a03f] font-bold">Poh </span>
                <span className="compact-land:hidden">Angka </span>
                <strong
                  data-testid="poh-rank"
                  className="font-mono-num text-[#e7cf9e] text-xs md:text-sm compact-land:text-[11px]"
                >
                  {gameState.currentPohRank}
                </strong>{' '}
                = Wild ({gameState.wildcardPointValue}p)
              </p>
            </div>
            <span className="lg:hidden compact-land:!hidden text-[10px] sm:text-[11px] font-mono-num font-bold text-[#e7cf9e] whitespace-nowrap">
              <span data-testid="poh-rank" className="sr-only">
                {gameState.currentPohRank}
              </span>
              <span className="hidden sm:inline">Wild ·{gameState.wildcardPointValue}p</span>
            </span>
          </div>
          <div className="hidden sm:block h-5 lg:h-6 compact-land:h-3.5 w-px bg-[#442d1f] shrink-0" aria-hidden="true" />
          <div className="hidden sm:block text-right shrink-0">
            <span className="hidden lg:block compact-land:hidden text-[10px] text-[#b7afa0]">Batas Jadi RT</span>
            <span className="font-mono-num text-[11px] lg:text-xs compact-land:text-[10px] font-bold text-[#f2ece0] whitespace-nowrap">
              {gameState.targetScore} <span className="hidden lg:inline compact-land:hidden">Poin</span>
              <span className="lg:hidden compact-land:inline">RT</span>
            </span>
          </div>
        </div>

        {/* RIGHT: EXIT/HOME, AUDIO (lg+), LEADERBOARD, ORIENTATION, MENU/RULES SHEET */}
        <div className="flex flex-nowrap items-center justify-end gap-1 md:gap-1.5 lg:gap-2 compact-land:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setLeaveConfirmOpen(true)}
            data-testid="home-btn"
            aria-label={playMode === 'ONLINE' ? 'Keluar Room' : 'Keluar / Ke Beranda'}
            title={playMode === 'ONLINE' ? 'Keluar Room' : 'Keluar / Ke Beranda'}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#8e413b]/80 bg-[#321714] hover:bg-[#461f1b] min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-[36px] md:px-2.5 md:py-1.5 compact-land:!min-w-0 compact-land:!min-h-[28px] compact-land:!h-7 compact-land:!px-2 compact-land:!py-0 text-xs font-semibold text-[#f7d8d4] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b]"
          >
            <LogOut className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#f0b4ae]" aria-hidden="true" />
            <span className="hidden lg:inline compact-land:hidden">Keluar</span>
          </button>

          <button
            type="button"
            onClick={() => handleUpdateAudio({ bgmEnabled: !audioSettings.bgmEnabled })}
            data-testid="toggle-bgm-btn"
            aria-pressed={audioSettings.bgmEnabled}
            aria-label={audioSettings.bgmEnabled ? 'Matikan lagu latar' : 'Nyalakan lagu latar'}
            title="Lagu Latar (Lounge Pos Ronda)"
            className={`hidden lg:inline-flex compact-land:hidden items-center gap-1 rounded-lg border px-2.5 min-h-[36px] py-1.5 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
              audioSettings.bgmEnabled
                ? 'border-[#785c3a] bg-[#291e12] text-[#e7cf9e] hover:bg-[#362717]'
                : 'border-[#785c3a] bg-[#1a110c] text-[#c7bfb0] hover:text-[#f2ece0]'
            }`}
          >
            <Music className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{audioSettings.bgmEnabled ? 'Musik' : 'Musik Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleUpdateAudio({ sfxEnabled: !audioSettings.sfxEnabled })}
            data-testid="toggle-sfx-btn"
            aria-pressed={audioSettings.sfxEnabled}
            aria-label={audioSettings.sfxEnabled ? 'Matikan efek suara' : 'Nyalakan efek suara'}
            title="Efek Suara Kartu & Aksi"
            className={`hidden lg:inline-flex compact-land:hidden items-center gap-1 rounded-lg border px-2.5 min-h-[36px] py-1.5 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
              audioSettings.sfxEnabled
                ? 'border-[#529274] bg-[#112c21] text-[#c6dfd0] hover:bg-[#173b2d]'
                : 'border-[#785c3a] bg-[#1a110c] text-[#c7bfb0] hover:text-[#f2ece0]'
            }`}
          >
            {audioSettings.sfxEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>SFX</span>
          </button>

          <button
            type="button"
            onClick={() => setLeaderboardOpen(true)}
            data-testid="leaderboard-btn"
            aria-label="Lihat Klasemen dan Poin"
            title="Lihat Klasemen & Poin"
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#785c3a] bg-[#291e12] min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-[36px] md:px-3 md:py-1.5 compact-land:!min-w-0 compact-land:!min-h-[28px] compact-land:!h-7 compact-land:!px-2 compact-land:!py-0 text-xs font-semibold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
          >
            <Trophy className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#d4a03f]" aria-hidden="true" />
            <span className="hidden md:inline compact-land:!hidden">Poin</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMobileOrientation}
            data-testid="game-orientation-btn"
            title={isLandscapeViewport ? 'Pindah ke Mode Portrait (Tegak)' : 'Pindah ke Mode Landscape (Miring)'}
            className="inline-flex lg:hidden compact-land:!inline-flex items-center justify-center gap-1 rounded-lg border border-[#785c3a] bg-[#291e12] px-1.5 sm:px-2.5 min-h-[44px] md:min-h-[36px] md:py-1.5 compact-land:!min-h-[28px] compact-land:!h-7 compact-land:!px-2 compact-land:!py-0 text-[10px] sm:text-xs font-semibold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#d4a03f] shrink-0" aria-hidden="true" />
            <span className="compact-land:text-[10px]">
              {isLandscapeViewport ? 'Portrait' : 'Landscape'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            data-testid="rules-btn"
            aria-label="Menu, Audio, dan Aturan"
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#785c3a] bg-[#261912] min-w-[44px] min-h-[44px] md:min-w-[36px] md:min-h-[36px] lg:min-w-0 lg:px-3 md:py-1.5 compact-land:!min-w-0 compact-land:!min-h-[28px] compact-land:!h-7 compact-land:!px-2 compact-land:!py-0 text-xs font-semibold text-[#ede5d4] hover:bg-[#332219] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
          >
            <BookOpen className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#d4a03f]" aria-hidden="true" />
            <span className="hidden lg:inline compact-land:!hidden">Aturan &amp; Audio</span>
          </button>
        </div>
      </header>

      {/* OPEN FELT TABLETOP (Maximum card arena breathing room, zero heavy dark rims on mobile) */}
      <main className="relative flex-1 min-h-0 safe-px flex flex-col md:flex-row items-center justify-center px-1.5 py-1 md:px-4 md:py-2 compact-land:!px-2 compact-land:!py-0.5 overflow-hidden">
        {/* ONLINE VOICE BAR & RECONNECT / AUTO-BOT BANNER */}
        {playMode === 'ONLINE' ? (
          <div className="mb-1 md:mb-0 md:absolute md:top-3 md:left-6 compact-land:!absolute compact-land:!top-1.5 compact-land:!left-3 z-30 shrink-0">
            <VoiceControlsBar
              micMode={micMode}
              pttPressed={pttPressed}
              isSpeaking={isLocalSpeaking}
              speakerEnabled={speakerEnabled}
              onChangeMicMode={handleChangeMicMode}
              onPttPress={handlePttPress}
              onToggleSpeaker={handleToggleSpeaker}
            />
          </div>
        ) : null}

        {playMode === 'ONLINE' &&
        (wsStatus !== 'CONNECTED' || (!isOnlineSpectator && myOnlineSeat?.aiControlled)) ? (
          <div
            role="status"
            data-testid="online-reconnect-banner"
            className="mb-1 md:mb-0 md:absolute md:top-3 md:right-6 compact-land:!absolute compact-land:!top-1.5 compact-land:!right-3 z-30 shrink-0 rounded-xl border border-[#c69032] bg-[#1a110c]/95 px-3 py-1.5 text-[11px] font-semibold text-[#f2ece0] shadow-xl flex items-center gap-2 max-w-[94vw]"
          >
            {wsStatus !== 'CONNECTED' ? (
              <>
                <Radio className="w-3.5 h-3.5 text-[#e0a42b] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Sinyal terputus, menyambung ulang... Bot menjaga giliranmu.
                </span>
              </>
            ) : (
              <>
                <span className="truncate text-[#f5d07a]">
                  Auto-Bot aktif menjaga giliranmu (AFK).
                </span>
                <button
                  type="button"
                  onClick={() => wsClientRef.current?.send({ type: 'RESUME_CONTROL' })}
                  data-testid="resume-control-btn"
                  className="min-h-[44px] md:min-h-[30px] compact-land:!min-h-[28px] rounded-lg bg-[#c69032] px-3 py-1 text-[11px] font-extrabold text-[#1a110b] hover:bg-[#e0a42b] cursor-pointer shrink-0"
                >
                  Ambil Alih
                </button>
              </>
            )}
          </div>
        ) : null}

        {playMode === 'ONLINE' &&
        ((onlineRoom?.spectators?.length ?? 0) > 0 || spectatorBannerMsg) ? (
          <div className="mb-1 md:mb-0 md:absolute md:top-3 md:right-6 compact-land:!absolute compact-land:!top-1.5 compact-land:!right-3 z-30 flex flex-col items-end gap-1 pointer-events-none max-w-[92vw]">
            {(onlineRoom?.spectators?.length ?? 0) > 0 ? (
              <div
                data-testid="table-spectators-badge"
                className="rounded-full border border-[#785c3a] bg-[#1a110c]/90 px-2.5 py-0.5 text-[10px] font-bold text-[#e7cf9e] shadow"
              >
                👀 Penonton ({onlineRoom!.spectators!.length}):{' '}
                {onlineRoom!.spectators!.map((sp) => sp.name).join(', ')}
              </div>
            ) : null}
            {spectatorBannerMsg ? (
              <div
                key={spectatorBannerMsg.key}
                data-testid="spectator-chat-bubble"
                className="rounded-xl border border-[#c69032] bg-[#1d120c] px-2.5 py-1 text-[11px] font-bold text-[#f2ece0] shadow-xl anim-emote-pop max-w-[260px]"
              >
                <span className="mr-1">{spectatorBannerMsg.emoji}</span>
                <span className="text-[#e7cf9e] mr-1">{spectatorBannerMsg.senderName}:</span>
                <span>{spectatorBannerMsg.text}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Open Felt Playing Area (subtle brass hairline ring only on tablet/desktop, frameless on phones) */}
        <div className="relative w-full max-w-[1320px] flex-1 md:h-full compact-land:!h-full md:rounded-[140px] lg:rounded-[200px] md:border md:border-[#c69032]/20 flex flex-col justify-between px-1 py-1 md:px-6 md:py-2.5 compact-land:!px-1.5 compact-land:!py-0.5 overflow-hidden">
          {/* Shuffle & Dealing Overlay */}
          {isDealing ? (
            <DealOverlay
              dealerName={gameState.players[gameState.dealerIndex]?.name ?? 'Pengocok'}
              pohCard={gameState.pohIndicatorCard}
              roundNumber={gameState.roundNumber}
              isRedeal={isRedealAnim}
              onComplete={handleDealComplete}
            />
          ) : null}

          {/* Natural flying card burst when a player tosses/places cards on table */}
          {tossBurst ? (() => {
            const actorIdx = gameState.players.findIndex((p) => p.id === tossBurst.playerId);
            const relPos = actorIdx >= 0 ? (actorIdx - mySeatIndex + 4) % 4 : 0;
            const startX = relPos === 1 ? '-260px' : relPos === 3 ? '260px' : '0px';
            const startY = relPos === 2 ? '-175px' : relPos === 0 ? '185px' : '0px';
            const startRot = relPos === 1 ? '-18deg' : relPos === 3 ? '18deg' : '-8deg';
            return (
              <div
                key={tossBurst.id}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
              >
                <div
                  style={
                    {
                      '--start-x': startX,
                      '--start-y': startY,
                      '--start-rot': startRot,
                    } as React.CSSProperties
                  }
                  className="relative flex items-center anim-toss-center"
                >
                  <div
                    className={`w-11 h-16 rounded-md border shadow-xl ${
                      tossBurst.isDiscard
                        ? 'border-red-300/70 card-back-pattern'
                        : 'border-amber-300 card-surface'
                    }`}
                  />
                  {!tossBurst.isDiscard ? (
                    <div className="-ml-7 rotate-6 w-11 h-16 rounded-md border border-amber-300 card-surface shadow-xl" />
                  ) : null}
                </div>
              </div>
            );
          })() : null}

          {/* Flying tomato throw animation across tabletop */}
          {flyingTomato ? (() => {
            const seatOffset = (seatId: string) => {
              const idx = gameState.players.findIndex((p) => p.id === seatId);
              const rel = idx >= 0 ? (idx - mySeatIndex + 4) % 4 : 0;
              if (rel === 1) return { x: '-160px', y: '-35px' };
              if (rel === 2) return { x: '0px', y: '-155px' };
              if (rel === 3) return { x: '160px', y: '-35px' };
              return { x: '0px', y: '165px' };
            };
            const from = seatOffset(flyingTomato.fromSeatId);
            const to = seatOffset(flyingTomato.targetSeatId);
            return (
              <div
                key={flyingTomato.id}
                aria-hidden="true"
                data-testid="flying-tomato"
                className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center"
              >
                <div
                  style={
                    {
                      '--tom-from-x': from.x,
                      '--tom-from-y': from.y,
                      '--tom-to-x': to.x,
                      '--tom-to-y': to.y,
                    } as React.CSSProperties
                  }
                  className="text-3xl sm:text-4xl drop-shadow-2xl anim-tomato-fly"
                >
                  🍅
                </div>
              </div>
            );
          })() : null}

          {tomatoAiming ? (
            <div
              role="status"
              data-testid="tomato-aim-banner"
              className="pointer-events-auto absolute bottom-8 md:bottom-9 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-2 rounded-full border border-[#ff6b5b] bg-[#3b1512]/95 px-3 py-1 text-[11px] sm:text-xs font-bold text-[#ffe5e2] shadow-2xl max-w-[92vw]"
            >
              <span className="truncate">🎯 Tap profil pemain untuk lempar tomat</span>
              <button
                type="button"
                onClick={() => setTomatoAiming(false)}
                className="rounded-full bg-[#61211c] hover:bg-[#7d2a24] px-2 py-0.5 text-[10px] font-extrabold text-white cursor-pointer shrink-0"
              >
                Batal
              </button>
            </div>
          ) : null}

          {/* RESPONSIVE TABLE GRID */}
          <div className="flex-1 min-h-0 grid grid-cols-3 grid-rows-[auto_1fr] md:grid-cols-[138px_1fr_138px] lg:grid-cols-[168px_1fr_168px] md:grid-rows-[auto_1fr] compact-land:!grid-cols-[112px_1fr_112px] compact-land:!grid-rows-[auto_minmax(0,1fr)] items-start md:items-center compact-land:!items-stretch gap-1 md:gap-x-3 md:gap-y-1 compact-land:!gap-x-1.5 compact-land:!gap-y-0.5 my-0.5 compact-land:!my-0">
            {/* TOP SEAT */}
            <div className="order-2 md:order-1 compact-land:!order-1 col-span-1 md:col-span-3 compact-land:!col-span-3 flex justify-center min-w-0 compact-land:items-center">
              <PlayerSeat
                player={topBot}
                avatarId={seatAvatarById.get(topBot.id)}
                phase={gameState.phase}
                isCurrentTurn={
                  gameState.phase === 'PLAYING' && currentPlayer.id === topBot.id
                }
                isDealer={gameState.dealerIndex === topSeatIndex}
                isFixedDealer={gameState.fixedDealerId === topBot.id}
                targetScore={gameState.targetScore}
                position="top"
                thinkingLabel={getNaturalBotThinkingLabel(topBot.id, gameState.moveCount)}
                isOffline={seatOfflineById.get(topBot.id) ?? false}
                aiControlled={seatAiById.get(topBot.id)?.active ?? false}
                aiTakeoverReason={seatAiById.get(topBot.id)?.reason ?? null}
                activeEmote={activeEmotes[topBot.id] ?? null}
                voiceMode={seatVoiceById.get(topBot.id)?.voiceMode ?? 'OFF'}
                isSpeaking={seatVoiceById.get(topBot.id)?.isSpeaking ?? false}
                tomatoTargetMode={tomatoAiming}
                tomatoImpact={tomatoImpactSeatId === topBot.id}
                tomatoStainKey={tomatoStains[topBot.id] ?? null}
                turnStartedAt={
                  playMode === 'ONLINE' ? (onlineRoom?.turnStartedAt ?? null) : soloTurnStartedAt
                }
                turnTimeoutMs={playMode === 'ONLINE' ? (onlineRoom?.turnTimeoutMs ?? 90_000) : 90_000}
                onThrowTomato={() => handleThrowTomato(topBot.id as 'p1' | 'p2' | 'p3' | 'p4')}
                onInspectPlayer={buildSeatInspectHandler(topBot.id, topBot.name)}
              />
            </div>

            {/* LEFT SEAT */}
            <div className="order-1 md:order-2 compact-land:!order-2 col-span-1 flex justify-center md:justify-start compact-land:!justify-start compact-land:self-center min-w-0">
              <PlayerSeat
                player={leftBot}
                avatarId={seatAvatarById.get(leftBot.id)}
                phase={gameState.phase}
                isCurrentTurn={
                  gameState.phase === 'PLAYING' && currentPlayer.id === leftBot.id
                }
                isDealer={gameState.dealerIndex === leftSeatIndex}
                isFixedDealer={gameState.fixedDealerId === leftBot.id}
                targetScore={gameState.targetScore}
                position="left"
                thinkingLabel={getNaturalBotThinkingLabel(leftBot.id, gameState.moveCount)}
                isOffline={seatOfflineById.get(leftBot.id) ?? false}
                aiControlled={seatAiById.get(leftBot.id)?.active ?? false}
                aiTakeoverReason={seatAiById.get(leftBot.id)?.reason ?? null}
                activeEmote={activeEmotes[leftBot.id] ?? null}
                voiceMode={seatVoiceById.get(leftBot.id)?.voiceMode ?? 'OFF'}
                isSpeaking={seatVoiceById.get(leftBot.id)?.isSpeaking ?? false}
                tomatoTargetMode={tomatoAiming}
                tomatoImpact={tomatoImpactSeatId === leftBot.id}
                tomatoStainKey={tomatoStains[leftBot.id] ?? null}
                turnStartedAt={
                  playMode === 'ONLINE' ? (onlineRoom?.turnStartedAt ?? null) : soloTurnStartedAt
                }
                turnTimeoutMs={playMode === 'ONLINE' ? (onlineRoom?.turnTimeoutMs ?? 90_000) : 90_000}
                onThrowTomato={() => handleThrowTomato(leftBot.id as 'p1' | 'p2' | 'p3' | 'p4')}
                onInspectPlayer={buildSeatInspectHandler(leftBot.id, leftBot.name)}
              />
            </div>

            {/* CENTER FELT ARENA */}
            <section
              aria-label="Tumpukan Kartu Terbuka di Meja"
              data-testid="table-arena"
              className="order-4 md:order-3 compact-land:!order-3 col-span-3 md:col-span-1 compact-land:!col-span-1 w-full h-full min-h-[150px] md:min-h-0 compact-land:!min-h-0 flex flex-col items-center justify-center compact-land:!justify-start px-1 md:px-2 py-2 md:py-0 compact-land:!px-1 compact-land:!py-0.5 overflow-visible md:overflow-hidden compact-land:!overflow-y-auto no-scrollbar"
            >
              {gameState.tableMelds.length === 0 ? (
                <div className="compact-land:my-auto flex flex-col items-center justify-center text-center text-[#d2ddd6] gap-1.5 md:gap-2 compact-land:gap-1 py-3 md:py-4 compact-land:py-1">
                  <Layers className="w-7 h-7 md:w-8 md:h-8 compact-land:w-5 compact-land:h-5 text-[#93b0a0]" aria-hidden="true" />
                  <p className="font-display font-bold text-sm md:text-base compact-land:text-xs text-[#f2ece0]">
                    Meja Masih Kosong (Fase Pembukaan)
                  </p>
                  <p className="text-[11px] md:text-xs compact-land:hidden max-w-md text-[#c2cfc7] px-2">
                    Semua pemain wajib membuka minimal 1 Seri sekembang (&gt;= 4 kartu) sebelum giliran normal dimulai.
                  </p>
                </div>
              ) : (
                <div className="w-full compact-land:my-auto flex flex-wrap items-center justify-center content-center compact-land:content-start gap-1.5 md:gap-2 compact-land:gap-1.5">
                  {gameState.tableMelds.map((meld) => (
                    <TableMeldGroup
                      key={meld.id}
                      meld={meld}
                      ownerName={playerNameById.get(meld.ownerId) ?? meld.ownerId}
                      humanPlayerId={myPlayerId}
                      canAttemptLayOff={
                        gameState.phase === 'PLAYING' &&
                        isMyTurn &&
                        selectedIds.size > 0
                      }
                      compact={gameState.tableMelds.length > 7}
                      isRecentlyUpdated={recentMeldId === meld.id}
                      newlyAddedCardIds={newlyAddedCardIds}
                      onLayOffClick={handleAttemptLayOff}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* RIGHT SEAT */}
            <div className="order-3 md:order-4 compact-land:!order-4 col-span-1 flex justify-center md:justify-end compact-land:!justify-end compact-land:self-center min-w-0">
              <PlayerSeat
                player={rightBot}
                avatarId={seatAvatarById.get(rightBot.id)}
                phase={gameState.phase}
                isCurrentTurn={
                  gameState.phase === 'PLAYING' && currentPlayer.id === rightBot.id
                }
                isDealer={gameState.dealerIndex === rightSeatIndex}
                isFixedDealer={gameState.fixedDealerId === rightBot.id}
                targetScore={gameState.targetScore}
                position="right"
                thinkingLabel={getNaturalBotThinkingLabel(rightBot.id, gameState.moveCount)}
                isOffline={seatOfflineById.get(rightBot.id) ?? false}
                aiControlled={seatAiById.get(rightBot.id)?.active ?? false}
                aiTakeoverReason={seatAiById.get(rightBot.id)?.reason ?? null}
                activeEmote={activeEmotes[rightBot.id] ?? null}
                voiceMode={seatVoiceById.get(rightBot.id)?.voiceMode ?? 'OFF'}
                isSpeaking={seatVoiceById.get(rightBot.id)?.isSpeaking ?? false}
                tomatoTargetMode={tomatoAiming}
                tomatoImpact={tomatoImpactSeatId === rightBot.id}
                tomatoStainKey={tomatoStains[rightBot.id] ?? null}
                turnStartedAt={
                  playMode === 'ONLINE' ? (onlineRoom?.turnStartedAt ?? null) : soloTurnStartedAt
                }
                turnTimeoutMs={playMode === 'ONLINE' ? (onlineRoom?.turnTimeoutMs ?? 90_000) : 90_000}
                onThrowTomato={() => handleThrowTomato(rightBot.id as 'p1' | 'p2' | 'p3' | 'p4')}
                onInspectPlayer={buildSeatInspectHandler(rightBot.id, rightBot.name)}
              />
            </div>
          </div>

          {/* LIVE ACTIVITY LOG TICKER */}
          <div className="flex justify-center shrink-0 pt-0.5 compact-land:hidden">
            <div
              data-testid="activity-ticker"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-full bg-[#092319]/80 border border-[#529274]/40 px-3 py-1 text-[11px] md:text-xs text-[#dce5df] max-w-full md:max-w-2xl"
            >
              <History className="w-3.5 h-3.5 text-[#d4a03f] shrink-0" aria-hidden="true" />
              <span className="truncate">{latestLog?.message ?? 'Siap bermain Ngebok.'}</span>
            </div>
          </div>
        </div>
      </main>

      {/* BOTTOM HUMAN HAND DOCK */}
      <HandDock
        player={humanPlayer}
        avatarId={seatAvatarById.get(myPlayerId) ?? activeProfile?.avatarId}
        phase={gameState.phase}
        isDealing={isDealing}
        dealCycleKey={dealCycleKey}
        isMyTurn={isMyTurn}
        isDealer={gameState.dealerIndex === mySeatIndex}
        isFixedDealer={gameState.fixedDealerId === myPlayerId}
        targetScore={gameState.targetScore}
        sortedHand={sortedHand}
        sortMode={sortMode}
        selectedIds={selectedIds}
        pendingPlacement={pendingPlacement}
        statusMessage={statusMessage}
        isErrorStatus={Boolean(errorToast)}
        onToggleCard={handleToggleCard}
        onClearSelection={handleClearSelection}
        onToggleSort={handleToggleSort}
        onCancelPlacement={handleCancelPlacement}
        onConfirmPlacement={handleConfirmPlacement}
        onSubmitOpening={handleSubmitOpening}
        onDeclareBute={handleDeclareBute}
        onSubmitNewRun={handleSubmitNewRun}
        onSubmitNewSet={handleSubmitNewSet}
        onDiscardDead={handleDiscardDead}
        activeEmote={activeEmotes[myPlayerId] ?? null}
        onSendEmote={handleSendEmote}
        onSendChat={handleSendChat}
        tomatoAiming={tomatoAiming}
        onToggleTomatoAim={() => setTomatoAiming((prev) => !prev)}
        onThrowTomatoSelfSeat={() => handleThrowTomato(myPlayerId as 'p1' | 'p2' | 'p3' | 'p4')}
        tomatoImpact={tomatoImpactSeatId === myPlayerId}
        tomatoStainKey={tomatoStains[myPlayerId] ?? null}
        isSpectator={isOnlineSpectator}
        spectatorName={
          onlineRoom?.spectators?.find((sp) => sp.spectatorId === onlineRoom.yourSpectatorId)?.name
        }
      />

      {/* MODALS */}
      {gameState.phase === 'ROUND_OVER' ? (
        <ScoreboardModal
          state={gameState}
          onNextRound={handleNextRound}
          onNewMatch={() => handleNewMatch()}
          isOnlineMode={playMode === 'ONLINE'}
          nightRecap={playMode === 'ONLINE' ? (onlineRoom?.nightRecap ?? null) : soloNightRecap}
          waitingSpectators={playMode === 'ONLINE' ? (onlineRoom?.spectators ?? []) : []}
          onRotateLoserMatch={handleRotateLoserMatch}
          isOnlineHost={
            playMode === 'ONLINE' &&
            Boolean(
              onlineRoom &&
                !onlineRoom.isSpectator &&
                (onlineRoom.hostSeatId === onlineRoom.yourSeatId ||
                  (() => {
                    const hostSeat = onlineRoom.seats.find(
                      (s) => s.seatId === onlineRoom.hostSeatId
                    );
                    return (
                      !hostSeat ||
                      !hostSeat.connected ||
                      hostSeat.aiControlled ||
                      hostSeat.isBot
                    );
                  })())
            )
          }
        />
      ) : null}

      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        state={gameState}
        initialTab="MATCH"
        wsStatus={wsStatus}
        activeProfile={activeProfile}
        localProfiles={profileState.profiles}
        onFetchGlobalLeaderboard={handleFetchGlobalLeaderboard}
      />

      <RulesDrawer
        isOpen={rulesOpen}
        onClose={() => setRulesOpen(false)}
        targetScore={targetScore}
        onChangeTargetScore={handleChangeTargetScore}
        wildcardPointValue={wildcardPointValue}
        onChangeWildcardPoints={handleChangeWildcardPoints}
        botSpeedMs={botSpeedMs}
        onChangeBotSpeed={setBotSpeedMs}
        audioSettings={audioSettings}
        onUpdateAudio={handleUpdateAudio}
        onTestSfx={handleTestSfx}
        onRestartMatch={() => handleNewMatch()}
        isGameActive={true}
        isOnlineMode={playMode === 'ONLINE'}
        onGoHome={handleGoHome}
        onAbandonMatch={handleAbandonSoloMatch}
        isLandscapeViewport={isLandscapeViewport}
        onToggleOrientation={handleToggleMobileOrientation}
        canInstallApp={Boolean(installPromptEvent)}
        onInstallApp={handleInstallPwa}
      />

      {leaveConfirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-game-title"
          data-testid="leave-game-modal"
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
        >
          <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-[#785c3a] bg-[#1b110c] text-[#f2ece0] p-5 shadow-2xl space-y-4 safe-pb anim-sheet-up">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="leave-game-title" className="font-display text-lg font-extrabold text-[#fbf8f1]">
                  {playMode === 'ONLINE' ? 'Keluar dari Room?' : 'Tinggalkan Meja Solo?'}
                </h2>
                <p className="mt-1 text-xs text-[#c7bfb0] leading-relaxed">
                  {playMode === 'ONLINE'
                    ? isOnlineSpectator
                      ? 'Kamu akan keluar dari bangku penonton room ini.'
                      : 'Kursimu di room online akan digantikan Bot AI jika keluar sekarang.'
                    : 'Pilih apakah progres ronde ini mau disimpan sementara atau langsung diakhiri.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(false)}
                aria-label="Tutup konfirmasi keluar"
                className="min-w-[38px] min-h-[38px] rounded-lg border border-[#442d1f] bg-[#261912] text-[#dfd1b5] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {playMode === 'ONLINE' ? (
                <button
                  type="button"
                  onClick={handleGoHome}
                  data-testid="leave-confirm-online-btn"
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#a8382f] px-4 text-sm font-extrabold text-white hover:bg-[#be4238] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  Keluar dari Room
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleGoHome}
                    data-testid="leave-save-home-btn"
                    className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#c69032] px-4 text-sm font-extrabold text-[#1a110b] hover:bg-[#e0a42b] cursor-pointer"
                  >
                    <Home className="w-4 h-4" aria-hidden="true" />
                    Simpan &amp; Ke Beranda
                  </button>
                  <button
                    type="button"
                    onClick={handleAbandonSoloMatch}
                    data-testid="leave-abandon-solo-btn"
                    className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#8e413b] bg-[#361715] px-4 text-sm font-bold text-[#f0b4ae] hover:bg-[#491f1c] cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    Akhiri &amp; Hapus Match
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(false)}
                data-testid="leave-cancel-btn"
                className="min-h-[44px] w-full inline-flex items-center justify-center rounded-xl border border-[#4a3021] bg-[#261912] px-4 text-xs font-bold text-[#ede5d4] hover:bg-[#332219] cursor-pointer"
              >
                Batal (Lanjut Main)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <UpdateBanner
        visible={updateInfo.available && !updateInfo.dismissed}
        latestVersion={updateInfo.version}
        applying={applyingUpdate}
        onApplyUpdate={() => void handleApplyPwaUpdate()}
        onDismiss={() => setUpdateInfo((prev) => ({ ...prev, dismissed: true }))}
      />

      {extremeBanner ? (
        <div
          role="status"
          data-testid="extreme-event-banner"
          className={`fixed top-14 left-1/2 -translate-x-1/2 z-[55] max-w-[92vw] rounded-2xl border-2 px-4 py-2.5 shadow-2xl flex items-center gap-2.5 ${
            extremeBanner.personaId === 'ikwan'
              ? 'border-[#387556] bg-[#0b2719]/95 text-[#e1f5e9]'
              : 'border-[#c69032] bg-[#2a120f]/95 text-[#fbe8cf]'
          }`}
        >
          <span className="text-xl shrink-0" aria-hidden="true">
            {extremeBanner.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <span className="block text-[10px] font-extrabold tracking-widest uppercase text-[#e7cf9e]">
              {extremeBanner.badge}
            </span>
            <p className="text-xs font-bold leading-snug">{extremeBanner.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setExtremeBanner(null)}
            aria-label="Tutup notifikasi"
            className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-[#e7cf9e] hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {orientationNotice ? (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] rounded-xl border border-[#c69032] bg-[#1b110c] px-4 py-2.5 text-xs font-semibold text-[#f2ece0] shadow-2xl"
        >
          {orientationNotice}
        </div>
      ) : null}

      <FriendProfileModal
        target={inspectedPlayer}
        onClose={() => setInspectedPlayer(null)}
        activeProfile={activeProfile}
        onlineLobbyRoomCode={
          onlineRoom && onlineRoom.status === 'LOBBY' ? onlineRoom.roomCode : null
        }
        onInspectPlayer={handleInspectPlayerProfile}
        onSendFriendRequest={handleSendFriendRequest}
        onRespondFriendRequest={handleRespondFriendRequest}
        onCancelFriendRequest={handleCancelFriendRequest}
        onRemoveFriend={(uid) => void handleRemoveFriend(uid)}
        onInviteFriend={handleInviteFriendToRoom}
        onJoinFriendRoom={handleJoinFriendRoom}
      />
    </div>
  );
}

export default App;
