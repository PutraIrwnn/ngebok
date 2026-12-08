import {
  BookOpen,
  Check,
  Crown,
  Download,
  Flame,
  Gauge,
  Globe,
  Music,
  Play,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Shuffle,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioSettings } from '../audio/soundEngine';
import {
  BOT_PERSONAS,
  EXTREME_BOT_POOL,
  SOLO_DIFFICULTY_OPTIONS,
  STANDARD_BOT_IDS,
} from '../engine/botPersonalities';
import type { BotPersonaId, Card, SoloDifficulty } from '../engine/types';
import type {
  OnlineRoomSnapshot,
  PublicPlayerDirectoryEntry,
  RoomBotMode,
} from '../network/protocol';
import type { WsConnectionStatus } from '../network/multiplayerClient';
import type { PlayerProfile } from '../profile/profileStore';
import type { InspectablePlayerTarget } from './FriendProfileModal';
import { OnlineLobbySection } from './OnlineLobbySection';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayingCard } from './PlayingCard';

interface HomeScreenProps {
  lobbyTab: 'SOLO' | 'ONLINE';
  onChangeLobbyTab: (tab: 'SOLO' | 'ONLINE') => void;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  targetScore: 100 | 150 | 200;
  onChangeTargetScore: (val: 100 | 150 | 200) => void;
  wildcardPointValue: number;
  onChangeWildcardPoints: (val: number) => void;
  botSpeedMs: number;
  onChangeBotSpeed: (ms: number) => void;
  soloDifficulty: SoloDifficulty;
  onChangeSoloDifficulty: (difficulty: SoloDifficulty) => void;
  extremeSquad: readonly [BotPersonaId, BotPersonaId, BotPersonaId];
  onToggleExtremePersona: (personaId: BotPersonaId) => void;
  onShuffleExtremeSquad: () => void;
  audioSettings: AudioSettings;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  hasActiveMatch: boolean;
  activeRoundNumber: number;
  onStartNewMatch: () => void;
  onResumeMatch: () => void;
  onOpenLeaderboard: () => void;
  onOpenRules: () => void;
  activeProfile: PlayerProfile | null;
  onOpenProfile: () => void;
  onOpenFriends?: () => void;
  isLandscapeViewport?: boolean;
  onToggleOrientation?: () => void;
  canInstallApp?: boolean;
  onInstallApp?: () => void;
  appVersion?: string;
  updateAvailable?: boolean;
  checkingUpdate?: boolean;
  updateCheckNotice?: string | null;
  onCheckUpdate?: () => void;
  wsUrl: string;
  onChangeWsUrl: (url: string) => void;
  wsStatus: WsConnectionStatus;
  onlineError: string | null;
  onlineRoom: OnlineRoomSnapshot | null;
  initialJoinCode: string;
  friendLiveMap?: ReadonlyMap<string, PublicPlayerDirectoryEntry>;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (roomCode: string) => void;
  onStartOnlineMatch: () => void;
  onLeaveOnlineRoom: () => void;
  onInviteFriend?: (targetUserId: string) => void;
  onRefreshFriends?: () => void;
  onSendFriendRequest?: (targetIdentifier: string) => Promise<string>;
  onRespondFriendRequest?: (requesterUserId: string, accept: boolean) => Promise<string>;
  onViewPlayerProfile?: (target: InspectablePlayerTarget) => void;
  onSetRoomBotMode?: (botMode: RoomBotMode) => void;
  onSwapSpectatorSeat?: (spectatorId: string, targetSeatId?: 'p1' | 'p2' | 'p3' | 'p4') => void;
}

const SHOWCASE_CARDS: Card[] = [
  { id: 'hero-qs', suit: 'SPADES', rank: 'Q', isWildcard: false, pointValue: 10 },
  { id: 'hero-ks', suit: 'SPADES', rank: 'K', isWildcard: false, pointValue: 10 },
  { id: 'hero-as', suit: 'SPADES', rank: 'A', isWildcard: false, pointValue: 10 },
  { id: 'hero-poh', suit: 'HEARTS', rank: '9', isWildcard: true, pointValue: 10 },
  { id: 'hero-jk', suit: 'JOKER', rank: 'JOKER', isWildcard: true, pointValue: 10 },
];

export function HomeScreen({
  lobbyTab,
  onChangeLobbyTab,
  playerName,
  onChangePlayerName,
  targetScore,
  onChangeTargetScore,
  wildcardPointValue,
  onChangeWildcardPoints,
  botSpeedMs,
  onChangeBotSpeed,
  soloDifficulty,
  onChangeSoloDifficulty,
  extremeSquad,
  onToggleExtremePersona,
  onShuffleExtremeSquad,
  audioSettings,
  onUpdateAudio,
  hasActiveMatch,
  activeRoundNumber,
  onStartNewMatch,
  onResumeMatch,
  onOpenLeaderboard,
  onOpenRules,
  activeProfile,
  onOpenProfile,
  onOpenFriends,
  isLandscapeViewport = false,
  onToggleOrientation,
  canInstallApp = false,
  onInstallApp,
  appVersion = '1.0.0',
  updateAvailable = false,
  checkingUpdate = false,
  updateCheckNotice = null,
  onCheckUpdate,
  wsUrl,
  onChangeWsUrl,
  wsStatus,
  onlineError,
  onlineRoom,
  initialJoinCode,
  friendLiveMap,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onStartOnlineMatch,
  onLeaveOnlineRoom,
  onInviteFriend,
  onRefreshFriends,
  onSendFriendRequest,
  onRespondFriendRequest,
  onViewPlayerProfile,
  onSetRoomBotMode,
  onSwapSpectatorSeat,
}: HomeScreenProps) {
  return (
    <div
      data-testid="home-screen"
      className="min-h-[100dvh] compact-land:h-[100dvh] w-full overflow-x-hidden tabletop-felt flex flex-col justify-between text-[#f2ece0]"
    >
      {/* Top Teak Bar */}
      <header className="wood-bezel border-b border-[#785c3a] safe-pt safe-px px-3 sm:px-6 py-2 sm:py-2.5 compact-land:!py-1 compact-land:!px-3 flex flex-nowrap items-center justify-between gap-1.5 sm:gap-4 shrink-0">
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
          <span className="hidden sm:inline-flex compact-land:inline-flex h-8 w-8 sm:h-9 sm:w-9 compact-land:h-7 compact-land:w-7 items-center justify-center rounded-lg bg-[#124232] border border-[#c69032] font-display font-extrabold text-xs sm:text-sm compact-land:text-xs text-[#f2ece0] shadow shrink-0">
            NB
          </span>
          <div className="min-w-0">
            <span className="font-display font-extrabold text-sm sm:text-base compact-land:text-sm tracking-tight text-[#f2ece0] block leading-none whitespace-nowrap">
              NGEBOK
            </span>
            <span className="hidden sm:block compact-land:!hidden text-[11px] text-[#dfd1b5] mt-0.5">
              Meja Kartu Remi Tradisional
            </span>
          </div>
        </div>

        {/* Audio, Profile & Rules Quick Controls */}
        <div className="flex flex-nowrap items-center justify-end gap-1 sm:gap-2 compact-land:gap-1 min-w-0">
          <button
            type="button"
            onClick={onOpenProfile}
            data-testid="profile-btn"
            className={`inline-flex items-center gap-1 rounded-lg border px-2 sm:px-3 min-h-[44px] md:min-h-[36px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
              activeProfile
                ? 'border-[#c69032] bg-[#291e12] text-[#f2ece0] hover:bg-[#362717]'
                : 'border-[#785c3a] bg-[#221710] text-[#e7cf9e] hover:bg-[#332219]'
            }`}
          >
            {activeProfile ? (
              <span className="inline-flex scale-75 -my-2 -ml-1">
                <PlayerAvatar playerId="p1" avatarId={activeProfile.avatarId} size="sm" />
              </span>
            ) : (
              <User className="w-3.5 h-3.5 text-[#d4a03f] shrink-0" aria-hidden="true" />
            )}
            <span className="truncate max-w-[52px] sm:max-w-[130px] compact-land:max-w-[84px]">
              {activeProfile ? activeProfile.displayName : 'Akun'}
            </span>
            {(activeProfile?.incomingFriendRequests?.length ?? 0) > 0 ? (
              <span
                data-testid="friend-requests-badge"
                className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#e0a42b] px-1 text-[10px] font-extrabold text-[#1a110b]"
                title={`${activeProfile?.incomingFriendRequests?.length} permintaan berteman menunggu konfirmasi`}
              >
                {activeProfile?.incomingFriendRequests?.length}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => onUpdateAudio({ bgmEnabled: !audioSettings.bgmEnabled })}
            data-testid="home-toggle-bgm-btn"
            aria-pressed={audioSettings.bgmEnabled}
            className={`hidden md:inline-flex compact-land:hidden items-center gap-1.5 rounded-lg border px-3 min-h-[36px] py-1.5 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
              audioSettings.bgmEnabled
                ? 'border-[#785c3a] bg-[#291e12] text-[#e7cf9e] hover:bg-[#362717]'
                : 'border-[#785c3a] bg-[#1a110c] text-[#c7bfb0] hover:text-[#f2ece0]'
            }`}
          >
            <Music className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{audioSettings.bgmEnabled ? 'Musik ON' : 'Musik OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateAudio({ sfxEnabled: !audioSettings.sfxEnabled })}
            data-testid="home-toggle-sfx-btn"
            aria-pressed={audioSettings.sfxEnabled}
            className={`hidden md:inline-flex compact-land:hidden items-center gap-1.5 rounded-lg border px-3 min-h-[36px] py-1.5 text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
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
            <span>{audioSettings.sfxEnabled ? 'SFX ON' : 'SFX OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            data-testid="home-leaderboard-btn"
            aria-label="Leaderboard"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#785c3a] bg-[#291e12] min-w-[44px] px-2 sm:px-3 min-h-[44px] md:min-h-[36px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 compact-land:!min-w-0 text-xs font-semibold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
          >
            <Trophy className="w-3.5 h-3.5 text-[#d4a03f]" aria-hidden="true" />
            <span className="hidden sm:inline compact-land:!hidden">Leaderboard</span>
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            data-testid="home-rules-btn"
            aria-label="Panduan dan Pengaturan"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#785c3a] bg-[#261912] min-w-[44px] px-2 sm:px-3 min-h-[44px] md:min-h-[36px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 compact-land:!min-w-0 text-xs font-semibold text-[#ede5d4] hover:bg-[#332219] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#d4a03f]" aria-hidden="true" />
            <span className="hidden sm:inline compact-land:!hidden">Panduan &amp; Audio</span>
          </button>

          {onToggleOrientation ? (
            <button
              type="button"
              onClick={onToggleOrientation}
              data-testid="home-orientation-btn"
              title={isLandscapeViewport ? 'Pindah ke tampilan Portrait (Tegak)' : 'Pindah ke tampilan Landscape (Miring & Layar Penuh)'}
              className="inline-flex lg:hidden compact-land:!inline-flex items-center gap-1 rounded-lg border border-[#785c3a] bg-[#291e12] px-2 sm:px-3 min-h-[44px] md:min-h-[36px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 text-[11px] sm:text-xs font-bold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] shrink-0"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#d4a03f] shrink-0" aria-hidden="true" />
              <span>{isLandscapeViewport ? 'Portrait' : 'Landscape'}</span>
            </button>
          ) : null}

          {canInstallApp && onInstallApp ? (
            <button
              type="button"
              onClick={onInstallApp}
              data-testid="home-install-btn"
              title="Install ke Android, Windows, macOS, atau Linux sebagai Aplikasi"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#c69032] bg-[#c69032] px-3 min-h-[36px] py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] text-xs font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7cf9e]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Install App</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Main Lobby Content (Phone Portrait 1-col, Tablet 2-col, Desktop & Mobile Landscape 12-col) */}
      <main className="flex-1 flex items-center justify-center safe-px px-3.5 sm:px-6 py-4 sm:py-6 compact-land:!py-1.5 compact-land:!px-3">
        <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 compact-land:!grid-cols-12 gap-4 sm:gap-6 compact-land:!gap-3 items-stretch">
          {/* LEFT / PRIMARY CARD: Title + Match Setup + Start CTA */}
          <section className="md:col-span-2 lg:col-span-7 compact-land:!col-span-7 rounded-2xl border border-[#785c3a]/80 bg-[#160f0b]/95 p-4 sm:p-6 md:p-7 compact-land:!p-3 shadow-[0_24px_60px_rgba(0,0,0,0.55)] flex flex-col justify-between gap-4 sm:gap-6 compact-land:!gap-2">
            <div>
              {/* Visual Card Fan Showcase */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 compact-land:!gap-2">
                <div>
                  <h1 className="font-display text-3xl sm:text-4xl md:text-5xl compact-land:!text-2xl font-extrabold tracking-tight text-[#f2ece0] leading-none">
                    NGEBOK
                  </h1>
                  <p className="mt-1.5 compact-land:!mt-1 text-xs font-semibold text-[#c7bfb0]">
                    108 Kartu (2 Dek + 4 Joker), 4 Pemain, Tanpa Cangkul
                  </p>
                  <p className="mt-2.5 sm:mt-3 text-xs sm:text-sm text-[#ddd4c4] max-w-md leading-relaxed compact-land:hidden">
                    Susun seri pembuka, jaga kartu Poh, kunci meja lawan, dan habiskan 21 kartumu sebelum poin menyentuh batas Ketua RT (poin langsung di-reset ke 0).
                  </p>
                </div>

                {/* Tactile mini card fan (hidden in compact-land so setup & Start CTA sit comfortably above the fold) */}
                <div className="flex items-center justify-start sm:justify-end pt-1 pr-1 shrink-0 compact-land:hidden" aria-hidden="true">
                  {SHOWCASE_CARDS.map((card, idx) => (
                    <div
                      key={card.id}
                      className={idx === 0 ? '' : '-ml-4 sm:-ml-5'}
                      style={{
                        transform: `rotate(${(idx - 2) * 5}deg) translateY(${Math.abs(idx - 2) * 2.5}px)`,
                      }}
                    >
                      <PlayingCard card={card} size="sm" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Mode Switch: Solo vs Online Mabar */}
              <div
                role="tablist"
                aria-label="Pilih mode permainan"
                className="mt-4 compact-land:!mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-[#120b07] border border-[#785c3a] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={lobbyTab === 'SOLO'}
                  onClick={() => onChangeLobbyTab('SOLO')}
                  data-testid="tab-solo-btn"
                  className={`min-h-[44px] sm:min-h-[40px] compact-land:!min-h-[32px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    lobbyTab === 'SOLO'
                      ? 'bg-[#2a1b12] text-[#e7cf9e] border border-[#785c3a]'
                      : 'text-[#c7bfb0] hover:text-[#f2ece0]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  Main Solo (vs 3 Bot)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={lobbyTab === 'ONLINE'}
                  onClick={() => onChangeLobbyTab('ONLINE')}
                  data-testid="tab-online-btn"
                  className={`min-h-[44px] sm:min-h-[40px] compact-land:!min-h-[32px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    lobbyTab === 'ONLINE'
                      ? 'bg-[#123d2d] text-[#f2ece0] border border-[#529274]'
                      : 'text-[#c7bfb0] hover:text-[#f2ece0]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  Main Online (Mabar)
                </button>
              </div>

              {/* Match Setup Form */}
              <div className="mt-4 compact-land:!mt-2 pt-3 compact-land:!pt-2 border-t border-[#3a261a] space-y-3.5 compact-land:!space-y-2">
                {/* Player Name + Solo Difficulty Mode (disabled once sitting inside an active waiting room) */}
                {!(lobbyTab === 'ONLINE' && onlineRoom?.status === 'LOBBY') ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 compact-land:!grid-cols-12 gap-3 compact-land:!gap-2">
                    <div
                      className={
                        lobbyTab === 'SOLO'
                          ? 'sm:col-span-5 compact-land:!col-span-5'
                          : 'sm:col-span-12 compact-land:!col-span-12'
                      }
                    >
                      <label
                        htmlFor="player-name-input"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#e7cf9e] mb-1.5 compact-land:mb-1"
                      >
                        <User className="w-3.5 h-3.5" aria-hidden="true" />
                        Nama Pemain di Meja
                      </label>
                      <input
                        id="player-name-input"
                        data-testid="player-name-input"
                        type="text"
                        maxLength={18}
                        autoComplete="off"
                        value={playerName}
                        onChange={(e) => onChangePlayerName(e.target.value)}
                        placeholder="Masukkan namamu…"
                        className="w-full min-h-[44px] compact-land:!min-h-[34px] compact-land:!py-1 rounded-xl border border-[#785c3a] bg-[#120b07] px-3.5 py-2 text-sm font-semibold text-[#f2ece0] placeholder:text-[#9e9484] focus:border-[#c69032] focus:outline-none focus:ring-2 focus:ring-[#c69032]/30"
                      />
                    </div>

                    {lobbyTab === 'SOLO' ? (
                      <div className="sm:col-span-7 compact-land:!col-span-7">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#e7cf9e] mb-1.5 compact-land:mb-1">
                          <Flame className="w-3.5 h-3.5 text-[#e0a42b]" aria-hidden="true" />
                          Mode Lawan Bot
                        </span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {SOLO_DIFFICULTY_OPTIONS.map((opt) => {
                            const selected = soloDifficulty === opt.id;
                            const isExtreme = opt.id === 'EXTREME';
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => onChangeSoloDifficulty(opt.id)}
                                data-testid={`solo-difficulty-${opt.id.toLowerCase()}`}
                                aria-pressed={selected}
                                title={opt.desc}
                                className={`min-h-[44px] md:min-h-[40px] compact-land:!min-h-[34px] compact-land:!py-0.5 rounded-xl border px-1.5 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
                                  selected
                                    ? isExtreme
                                      ? 'bg-[#6b1f18] text-[#f9e5b4] border-[#e0a42b] shadow'
                                      : 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                                    : isExtreme
                                      ? 'bg-[#1a0d0a] text-[#f0b4ae] border-[#a84c42] hover:border-[#e0a42b]'
                                      : 'bg-[#120b07] text-[#c7bfb0] border-[#785c3a] hover:border-[#c69032]'
                                }`}
                              >
                                <span className="block text-[11px] font-extrabold leading-tight">
                                  {opt.label}
                                </span>
                                <span
                                  className={`block text-[9px] leading-tight compact-land:hidden ${
                                    selected
                                      ? isExtreme
                                        ? 'text-[#f0c775]'
                                        : 'text-[#2a1a0e]'
                                      : 'text-[#9e9484]'
                                  }`}
                                >
                                  {opt.badge}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Target Score + Poh/Joker Points + Bot Speed (hidden while waiting inside a room lobby) */}
                {!(lobbyTab === 'ONLINE' && onlineRoom?.status === 'LOBBY') ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 compact-land:!grid-cols-3 gap-3.5 compact-land:!gap-2">
                    <div>
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#e7cf9e] mb-1.5 compact-land:mb-1">
                        <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                        Batas Jadi RT
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([100, 150, 200] as const).map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onChangeTargetScore(val)}
                            data-testid={`target-score-${val}`}
                            aria-pressed={targetScore === val}
                            className={`min-h-[44px] md:min-h-[38px] md:py-2 compact-land:!min-h-[34px] compact-land:!py-1 rounded-lg font-mono-num text-xs font-bold border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
                              targetScore === val
                                ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                                : 'bg-[#120b07] text-[#c7bfb0] border-[#785c3a] hover:border-[#c69032]'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="wildcard-points-input"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#e7cf9e] mb-1.5 compact-land:mb-1"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        Poin Poh &amp; Joker
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {([10, 15, 20] as const).map((pts) => (
                          <button
                            key={pts}
                            type="button"
                            onClick={() => onChangeWildcardPoints(pts)}
                            data-testid={`wildcard-points-${pts}`}
                            aria-pressed={wildcardPointValue === pts}
                            className={`min-h-[44px] md:min-h-[38px] md:py-2 compact-land:!min-h-[34px] compact-land:!py-1 rounded-lg font-mono-num text-xs font-bold border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
                              wildcardPointValue === pts
                                ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                                : 'bg-[#120b07] text-[#c7bfb0] border-[#785c3a] hover:border-[#c69032]'
                            }`}
                          >
                            {pts}
                          </button>
                        ))}
                        <div className="relative">
                          <span className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded bg-[#160f0b] px-1 text-[9px] font-bold uppercase tracking-wider text-[#d4a03f]">
                            Custom
                          </span>
                          <input
                            id="wildcard-points-input"
                            data-testid="wildcard-points-input"
                            type="number"
                            min={1}
                            max={100}
                            value={wildcardPointValue}
                            onChange={(e) => {
                              const parsed = Number.parseInt(e.target.value, 10);
                              if (!Number.isNaN(parsed)) {
                                onChangeWildcardPoints(parsed);
                              }
                            }}
                            aria-label="Custom poin Poh dan Joker"
                            title="Isi poin custom untuk Poh dan Joker (1–100)"
                            className={`min-h-[44px] md:min-h-[38px] md:py-2 compact-land:!min-h-[34px] compact-land:!py-1 w-full rounded-lg font-mono-num text-xs font-bold text-center border bg-[#120b07] text-[#f2ece0] focus:outline-none focus:ring-2 focus:ring-[#c69032] ${
                              ![10, 15, 20].includes(wildcardPointValue)
                                ? 'border-[#c69032] text-[#e7cf9e]'
                                : 'border-[#785c3a]'
                            }`}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="sm:col-span-2 lg:col-span-1 compact-land:!col-span-1">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#dfd1b5] mb-1.5 compact-land:mb-1">
                        <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                        Tempo Mikir Bot
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { label: 'Cepat', ms: 380 },
                          { label: 'Normal', ms: 900 },
                          { label: 'Santai', ms: 1450 },
                        ].map((opt) => (
                          <button
                            key={opt.ms}
                            type="button"
                            onClick={() => onChangeBotSpeed(opt.ms)}
                            data-testid={`bot-speed-${opt.label.toLowerCase()}`}
                            aria-pressed={botSpeedMs === opt.ms}
                            className={`min-h-[44px] md:min-h-[38px] md:py-2 compact-land:!min-h-[34px] compact-land:!py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
                              botSpeedMs === opt.ms
                                ? 'bg-[#1e5a42] text-[#f2ece0] border-[#529274]'
                                : 'bg-[#120b07] text-[#c7bfb0] border-[#785c3a] hover:border-[#529274]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Primary Action Buttons OR Online Mabar Controls */}
            {lobbyTab === 'ONLINE' ? (
              <OnlineLobbySection
                wsUrl={wsUrl}
                onChangeWsUrl={onChangeWsUrl}
                wsStatus={wsStatus}
                onlineError={onlineError}
                onlineRoom={onlineRoom}
                initialJoinCode={initialJoinCode}
                activeProfile={activeProfile}
                friendLiveMap={friendLiveMap}
                onCreateRoom={onCreateOnlineRoom}
                onJoinRoom={onJoinOnlineRoom}
                onStartOnlineMatch={onStartOnlineMatch}
                onLeaveRoom={onLeaveOnlineRoom}
                onInviteFriend={onInviteFriend}
                onRefreshFriends={onRefreshFriends}
                onOpenFriends={onOpenFriends ?? onOpenProfile}
                onSendFriendRequest={onSendFriendRequest}
                onRespondFriendRequest={onRespondFriendRequest}
                onViewPlayerProfile={onViewPlayerProfile}
                onSetRoomBotMode={onSetRoomBotMode}
                onSwapSpectatorSeat={onSwapSpectatorSeat}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-3 pt-1 sm:pt-2 compact-land:!pt-0">
                {hasActiveMatch ? (
                  <>
                    <button
                      type="button"
                      onClick={onResumeMatch}
                      data-testid="resume-game-btn"
                      className="flex-1 min-w-[200px] min-h-[48px] compact-land:!min-h-[40px] compact-land:!py-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#c69032] px-5 py-3 text-sm font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7cf9e]"
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      Lanjutkan Ronde {activeRoundNumber}
                    </button>
                    <button
                      type="button"
                      onClick={onStartNewMatch}
                      data-testid="start-game-btn"
                      className="min-h-[48px] compact-land:!min-h-[40px] compact-land:!py-2 inline-flex items-center justify-center gap-2 rounded-xl border border-[#785c3a] bg-[#261912] px-4 py-3 text-sm font-bold text-[#ede5d4] hover:bg-[#332219] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      Match Baru
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onStartNewMatch}
                    data-testid="start-game-btn"
                    className="w-full min-h-[48px] compact-land:!min-h-[40px] compact-land:!py-2 compact-land:!text-sm inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#c69032] px-6 py-3.5 text-base font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer shadow-md transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e7cf9e]"
                  >
                    <Play className="w-5 h-5 compact-land:w-4 compact-land:h-4 fill-current" aria-hidden="true" />
                    Mulai Main di Meja
                  </button>
                )}
              </div>
            )}
          </section>

          {/* RIGHT PANEL: Bot Roster */}
          <aside className="md:col-span-2 lg:col-span-5 compact-land:!col-span-5 flex flex-col">
            {/* Opponents List */}
            <div
              className={`rounded-2xl border overflow-hidden shadow-lg flex-1 ${
                soloDifficulty === 'EXTREME' && lobbyTab === 'SOLO'
                  ? 'border-[#a84c42] bg-[#1a0d0b]'
                  : 'border-[#529274]/80 bg-[#0c271d]'
              }`}
            >
              <div className="px-4 sm:px-5 compact-land:!px-3.5 py-3 compact-land:!py-2 border-b border-white/10 flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-sm compact-land:text-xs text-[#e7cf9e] flex items-center gap-1.5">
                  {soloDifficulty === 'EXTREME' && lobbyTab === 'SOLO' ? (
                    <>
                      <Flame className="w-4 h-4 text-[#e0a42b]" aria-hidden="true" />
                      <span>Squad Extreme (Pilih 3 dari 4)</span>
                    </>
                  ) : (
                    <span>
                      Lawan di Meja (3 Bot{' '}
                      {SOLO_DIFFICULTY_OPTIONS.find((d) => d.id === soloDifficulty)?.label ??
                        'Medium'}
                      )
                    </span>
                  )}
                </h2>
                {soloDifficulty === 'EXTREME' && lobbyTab === 'SOLO' ? (
                  <button
                    type="button"
                    onClick={onShuffleExtremeSquad}
                    data-testid="shuffle-extreme-squad-btn"
                    className="inline-flex items-center gap-1 rounded-md border border-[#785c3a] bg-[#2a1b12] px-2.5 min-h-[36px] compact-land:!min-h-[28px] text-[10px] font-bold text-[#e7cf9e] hover:bg-[#3a2618] cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" aria-hidden="true" />
                    Acak 3
                  </button>
                ) : null}
              </div>

              {soloDifficulty === 'EXTREME' && lobbyTab === 'SOLO' ? (
                <div className="divide-y divide-[#381a15]" data-testid="extreme-squad-roster">
                  {EXTREME_BOT_POOL.map((id, idx) => {
                    const bot = BOT_PERSONAS[id];
                    const isSelected = extremeSquad.includes(id);
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        onClick={() => onToggleExtremePersona(bot.id)}
                        data-testid={`extreme-bot-card-${bot.id}`}
                        className={`w-full text-left px-4 sm:px-5 compact-land:!px-3 py-3 compact-land:!py-1.5 flex items-center gap-3 compact-land:gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#25110e] hover:bg-[#2d1612]'
                            : 'bg-[#130908] opacity-65 hover:opacity-90'
                        }`}
                      >
                        <PlayerAvatar
                          playerId={`p${idx + 2}`}
                          avatarId={bot.avatarId}
                          size="sm"
                          isActive={isSelected}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-xs sm:text-sm compact-land:text-xs text-[#f2ece0] flex items-center gap-1.5">
                              <span>{bot.seatName}</span>
                              {isSelected ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-[#e0a42b] px-1.5 py-0.5 text-[9px] font-extrabold text-[#1a110b]">
                                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                                  Main
                                </span>
                              ) : null}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#3b1812] text-[#f5c89e] border border-[#a84c42] shrink-0">
                              {bot.skillLabel ?? bot.style}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#dec5bc] compact-land:hidden">
                            {bot.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-[#183529]">
                  {STANDARD_BOT_IDS.map((id, idx) => {
                    const bot = BOT_PERSONAS[id];
                    return (
                      <div
                        key={bot.id}
                        className="px-4 sm:px-5 compact-land:!px-3.5 py-3.5 compact-land:!py-2 flex items-center gap-3 compact-land:gap-2.5"
                      >
                        <PlayerAvatar
                          playerId={`p${idx + 2}`}
                          avatarId={bot.avatarId}
                          size="md"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-sm compact-land:text-xs text-[#f2ece0]">
                              {bot.seatName}
                            </span>
                            <span className="text-[11px] compact-land:text-[10px] font-semibold px-2 py-0.5 rounded bg-[#153628] text-[#c2d8cb] border border-[#529274]/70">
                              {bot.style}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs compact-land:text-[11px] text-[#c2cfc7]">
                            {bot.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      <footer className="safe-px safe-pb px-4 sm:px-6 py-2.5 text-center text-[11px] text-[#c2cfc7] shrink-0 compact-land:hidden flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span>Musik latar &amp; efek suara otomatis aktif saat kamu mulai berinteraksi di meja.</span>
        {onCheckUpdate ? (
          <button
            type="button"
            onClick={onCheckUpdate}
            disabled={checkingUpdate}
            data-testid="home-check-update-btn"
            className="inline-flex items-center gap-1 rounded-md border border-[#785c3a] bg-[#1b110c] px-2.5 min-h-[32px] text-[11px] font-semibold text-[#e7cf9e] hover:border-[#c69032] disabled:opacity-50 cursor-pointer"
          >
            v{appVersion} •{' '}
            {checkingUpdate
              ? 'Mengecek...'
              : updateAvailable
                ? 'Update Tersedia!'
                : updateCheckNotice || 'Cek Update'}
          </button>
        ) : null}
      </footer>
    </div>
  );
}
