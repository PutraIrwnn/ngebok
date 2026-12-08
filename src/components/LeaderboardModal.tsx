import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  Crown,
  History,
  RefreshCw,
  ShieldAlert,
  Trophy,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import type { GameState } from '../engine/types';
import type { WsConnectionStatus } from '../network/multiplayerClient';
import {
  buildPeriodLeaderboardFromRecords,
  type LeaderboardPeriod,
  type LeaderboardResponsePayload,
} from '../profile/leaderboard';
import type { PlayerProfile } from '../profile/profileStore';
import { PlayerAvatar } from './PlayerAvatar';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  state: GameState;
  initialTab?: 'MATCH' | 'GLOBAL';
  wsStatus?: WsConnectionStatus;
  activeProfile?: PlayerProfile | null;
  localProfiles?: readonly PlayerProfile[];
  onOpenProfile?: () => void;
  onFetchGlobalLeaderboard?: (period: LeaderboardPeriod) => Promise<LeaderboardResponsePayload>;
}

const PERIOD_OPTIONS: readonly { id: LeaderboardPeriod; label: string; resetHint: string }[] = [
  { id: 'WEEKLY', label: 'Mingguan', resetHint: 'Reset Senin 00:00 WIB' },
  { id: 'MONTHLY', label: 'Bulanan', resetHint: 'Reset Tgl 1 • 00:00 WIB' },
  { id: 'YEARLY', label: 'Tahunan', resetHint: 'Reset 1 Jan • 00:00 WIB' },
];

export function LeaderboardModal({
  isOpen,
  onClose,
  state,
  initialTab = 'MATCH',
  wsStatus = 'DISCONNECTED',
  activeProfile = null,
  localProfiles = [],
  onOpenProfile,
  onFetchGlobalLeaderboard,
}: LeaderboardModalProps) {
  const [tab, setTab] = useState<'MATCH' | 'GLOBAL'>(initialTab);
  const [period, setPeriod] = useState<LeaderboardPeriod>('WEEKLY');
  const [globalData, setGlobalData] = useState<LeaderboardResponsePayload | null>(null);
  const [loadingGlobal, setLoadingGlobal] = useState(false);
  const [serverSyncEnabled, setServerSyncEnabled] = useState(false);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      if (wsStatus === 'CONNECTED') {
        setServerSyncEnabled(true);
      }
    } else {
      setServerSyncEnabled(false);
    }
  }, [isOpen, initialTab, wsStatus]);

  const buildFallback = useCallback(
    (targetPeriod: LeaderboardPeriod): LeaderboardResponsePayload =>
      buildPeriodLeaderboardFromRecords({
        accounts: localProfiles.map((p) => ({
          userId: p.userId,
          username: p.username,
          displayName: p.displayName,
          avatarId: p.avatarId,
          soloPeriodic: p.soloPeriodic,
          onlinePeriodic: p.onlinePeriodic,
        })),
        period: targetPeriod,
        viewerUserId: activeProfile?.userId,
      }),
    [localProfiles, activeProfile?.userId]
  );

  const loadLeaderboard = useCallback(
    async (targetPeriod: LeaderboardPeriod, forceServer: boolean) => {
      if (forceServer && onFetchGlobalLeaderboard) {
        setLoadingGlobal(true);
        setIsOfflineFallback(false);
        try {
          const payload = await onFetchGlobalLeaderboard(targetPeriod);
          setGlobalData(payload);
          setServerSyncEnabled(true);
          setLoadingGlobal(false);
          return;
        } catch {
          setGlobalData(buildFallback(targetPeriod));
          setIsOfflineFallback(true);
          setLoadingGlobal(false);
          return;
        }
      }

      setGlobalData(buildFallback(targetPeriod));
      setIsOfflineFallback(false);
      setLoadingGlobal(false);
    },
    [onFetchGlobalLeaderboard, buildFallback]
  );

  useEffect(() => {
    if (isOpen && tab === 'GLOBAL') {
      const shouldQueryServer = wsStatus === 'CONNECTED' || serverSyncEnabled;
      void loadLeaderboard(period, shouldQueryServer);
    }
  }, [isOpen, tab, period, wsStatus, serverSyncEnabled, loadLeaderboard]);

  if (!isOpen) return null;

  // In Ngebok, LOWER total score is better (Pure Win = -50, penalties add positive points)
  const rankedPlayers = [...state.players].sort((a, b) => a.totalScore - b.totalScore);
  const currentDealerId = state.players[state.dealerIndex]?.id;
  const activePeriodMeta =
    PERIOD_OPTIONS.find((opt) => opt.id === period) ?? PERIOD_OPTIONS[0]!;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-modal-title"
      data-testid="leaderboard-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 overscroll-contain"
    >
      <div className="w-full max-w-2xl max-h-[88dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-2xl border border-[#785c3a] bg-[#1a110c] text-[#f7f2e7] shadow-2xl flex flex-col overflow-hidden anim-sheet-up safe-pb">
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-[#123d2d] border-b border-emerald-800/60 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="leaderboard-modal-title"
              className="font-display text-lg sm:text-xl font-extrabold text-[#fbf8f1] flex items-center gap-2"
            >
              <Trophy className="w-5 h-5 text-[#e0a42b] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {tab === 'GLOBAL' ? 'Leaderboard Akun Global' : 'Klasemen & Poin Meja'}
              </span>
            </h2>
            <p className="text-xs text-emerald-100/80 mt-0.5 truncate">
              {tab === 'GLOBAL'
                ? 'Peringkat akun terdaftar (Online + Solo Bot) • Mingguan, Bulanan & Tahunan'
                : `Ronde ${state.roundNumber} • Batas Jadi RT: ${state.targetScore} poin • Poh/Joker: ${state.wildcardPointValue} poin`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="close-leaderboard-btn"
            aria-label="Tutup klasemen"
            className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-2 rounded-lg text-emerald-100 hover:bg-black/25 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch Tabs: Klasemen Meja vs Leaderboard Akun Global */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-[#3a261a] flex flex-wrap gap-2 bg-[#160e09] shrink-0">
          <button
            type="button"
            data-testid="leaderboard-tab-match"
            onClick={() => setTab('MATCH')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              tab === 'MATCH'
                ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c] hover:text-[#f2ece0]'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            Klasemen Meja
          </button>

          <button
            type="button"
            data-testid="leaderboard-tab-global"
            onClick={() => setTab('GLOBAL')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              tab === 'GLOBAL'
                ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c] hover:text-[#f2ece0]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            Leaderboard Akun (Rank)
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-5 sm:space-y-6">
          {tab === 'MATCH' ? (
            <>
              {/* Live Standings */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-amber-200/85 font-semibold">
                  <span>Peringkat Sementara</span>
                  <span>Batas RT: {state.targetScore} Poin</span>
                </div>

                <div className="space-y-2">
                  {rankedPlayers.map((player, rankIdx) => {
                    const isFixed = state.fixedDealerId === player.id;
                    const isDealer = currentDealerId === player.id;
                    const progressPct = Math.min(
                      100,
                      Math.max(0, (player.totalScore / state.targetScore) * 100)
                    );
                    const remainingToLimit = state.targetScore - player.totalScore;

                    const roundStatus =
                      state.phase === 'ROUND_OVER'
                        ? 'Ronde selesai'
                        : player.isBute
                          ? 'Bute (+50)'
                          : player.hand.length === 0
                            ? 'Kartu habis'
                            : `${player.hand.length} kartu • ${player.deadCards.length} mati`;

                    return (
                      <div
                        key={player.id}
                        className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-4 ${
                          rankIdx === 0
                            ? 'border-[#c69032]/65 bg-[#122e22]'
                            : 'border-[#3a261a] bg-[#130c08]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-mono-num text-xs font-extrabold shrink-0 ${
                              rankIdx === 0
                                ? 'bg-[#c69032] text-[#1a110b]'
                                : 'bg-[#2a1a12] text-[#d6cfc2] border border-[#442d1f]'
                            }`}
                          >
                            {rankIdx + 1}
                          </span>

                          <PlayerAvatar
                            playerId={player.id}
                            size="sm"
                            isBute={player.isBute}
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-display font-bold text-sm text-[#fbf8f1] truncate">
                                {player.name}
                              </span>
                              {isDealer ? (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isFixed
                                      ? 'bg-[#e0a42b] text-[#1d120c]'
                                      : 'bg-amber-900/70 text-amber-200'
                                  }`}
                                >
                                  <Crown className="w-3 h-3" aria-hidden="true" />
                                  {isFixed ? 'Ketua RT' : 'Pengocok'}
                                </span>
                              ) : null}
                              {player.isBute ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-950 text-red-200 border border-red-700/60 text-[10px] font-bold">
                                  <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                                  BUTE
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-1 flex items-center gap-3 text-[11px] text-stone-400">
                              <span>{roundStatus}</span>
                              <span>•</span>
                              <span>
                                {remainingToLimit <= 0
                                  ? 'Tembus batas RT!'
                                  : `${remainingToLimit} poin lagi jadi RT`}
                              </span>
                            </div>

                            <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-black/45 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  player.totalScore >= state.targetScore
                                    ? 'bg-[#b8463e]'
                                    : player.totalScore >= state.targetScore * 0.75
                                      ? 'bg-[#c69032]'
                                      : 'bg-[#4f846b]'
                                }`}
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="block text-[10px] uppercase tracking-wider text-[#b7afa0]">
                            Total Poin
                          </span>
                          <span
                            className={`font-mono-num text-xl font-extrabold ${
                              player.totalScore >= state.targetScore
                                ? 'text-[#e58b83]'
                                : player.totalScore < 0
                                  ? 'text-[#b7d9c5]'
                                  : 'text-[#f2ece0]'
                            }`}
                          >
                            {player.totalScore}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Round-by-Round Score History */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-amber-200/85 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" aria-hidden="true" />
                  Riwayat Poin Per Ronde ({state.roundHistory.length})
                </h3>

                {state.roundHistory.length === 0 ? (
                  <div className="rounded-xl border border-[#3a261a] bg-[#130c08] px-4 py-5 text-center text-xs text-stone-400">
                    Belum ada ronde yang selesai. Poin tiap ronde akan tercatat di sini setelah ronde berakhir.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#3a261a] bg-[#130c08]">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#3a261a] text-left text-amber-200/75">
                          <th className="py-2.5 px-3 font-semibold">Ronde</th>
                          {state.players.map((p) => (
                            <th key={p.id} className="py-2.5 px-3 font-semibold text-right">
                              {p.name}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 font-semibold text-right">Hasil</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2b1b12]">
                        {[...state.roundHistory].reverse().map((round) => {
                          const winner = round.winnerId
                            ? state.players.find((p) => p.id === round.winnerId)?.name
                            : null;
                          return (
                            <tr key={round.roundNumber} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 px-3 font-mono-num font-bold text-stone-200">
                                #{round.roundNumber}
                              </td>
                              {state.players.map((p) => {
                                const entry = round.scores.find((s) => s.playerId === p.id);
                                if (!entry) {
                                  return (
                                    <td key={p.id} className="py-2.5 px-3 text-right text-stone-500">
                                      -
                                    </td>
                                  );
                                }
                                return (
                                  <td
                                    key={p.id}
                                    className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                                      entry.delta < 0
                                        ? 'text-[#b7d9c5]'
                                        : entry.reason === 'BUTE'
                                          ? 'text-[#e58b83]'
                                          : 'text-[#dfd1b5]'
                                    }`}
                                  >
                                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                                    {entry.reason === 'BUTE' ? (
                                      <span className="block text-[9px] font-normal text-red-300/80">
                                        Bute
                                      </span>
                                    ) : null}
                                  </td>
                                );
                              })}
                              <td className="py-2.5 px-3 text-right text-stone-300">
                                {round.isStalemate ? 'Buntu Total' : `${winner ?? '-'}`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="space-y-4">
              {/* Period Switcher + Refresh */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Pilih periode leaderboard"
                  className="inline-flex rounded-xl border border-[#3a261a] bg-[#120b07] p-1 gap-1"
                >
                  {PERIOD_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={period === opt.id}
                      data-testid={`leaderboard-period-${opt.id.toLowerCase()}`}
                      onClick={() => setPeriod(opt.id)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        period === opt.id
                          ? 'bg-[#123d2d] text-[#e7cf9e] border border-[#2a624b]'
                          : 'text-[#c7bfb0] hover:text-[#f2ece0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void loadLeaderboard(period, true)}
                  disabled={loadingGlobal || !onFetchGlobalLeaderboard}
                  data-testid="leaderboard-sync-server-btn"
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#c69032]/70 bg-[#2a1d11] px-3 text-xs font-bold text-[#e7cf9e] hover:bg-[#3a2818] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingGlobal ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {wsStatus === 'CONNECTED' || serverSyncEnabled
                    ? 'Muat Ulang Server'
                    : 'Muat Peringkat Server'}
                </button>
              </div>

              {/* Period Meta & Formula */}
              <div className="rounded-xl border border-[#2a624b] bg-[#0c271d] px-4 py-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#e7cf9e] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#c69032]" aria-hidden="true" />
                    {globalData?.periodLabel ?? activePeriodMeta.label}
                  </span>
                  <span className="text-[11px] text-[#9eb2a7]">{activePeriodMeta.resetHint}</span>
                </div>
                <p className="text-[11px] text-[#c2d8cb]">
                  Poin Rank: <strong className="text-[#f2ece0]">Menang Murni +15</strong> •{' '}
                  <strong className="text-[#f2ece0]">Selesai Aman +3</strong> •{' '}
                  <strong className="text-[#f0b4ae]">Kena Bute -5</strong> (dihitung dari{' '}
                  <strong className="text-[#e7cf9e]">Online + Solo Bot</strong>).
                </p>
              </div>

              {isOfflineFallback ? (
                <div className="rounded-xl border border-[#614729] bg-[#291e12] px-3.5 py-2.5 text-[11px] text-[#e7cf9e] flex items-center gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 text-[#e0a42b]" aria-hidden="true" />
                  <span>
                    Server ranking belum terjangkau, menampilkan peringkat akun yang tersimpan di perangkat ini.
                  </span>
                </div>
              ) : wsStatus !== 'CONNECTED' && !serverSyncEnabled && onFetchGlobalLeaderboard ? (
                <div className="rounded-xl border border-[#3a261a] bg-[#140c08] px-3.5 py-2.5 text-[11px] text-[#c7bfb0] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Menampilkan skor akun perangkat ini. Klik <strong className="text-[#e7cf9e]">Muat Peringkat Server</strong> untuk peringkat global semua pemain.
                  </span>
                </div>
              ) : null}

              {/* Previous Period Champion Highlight */}
              {globalData?.previousChampion ? (
                <div className="rounded-xl border border-[#614729] bg-[#1e140c] px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Award className="w-4 h-4 text-[#e0a42b] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="block text-[10px] uppercase tracking-wider text-[#d4a03f] font-bold">
                        Juara #1 Periode Sebelumnya
                      </span>
                      <p className="text-xs font-bold text-[#f2ece0] truncate">
                        {globalData.previousChampion.displayName}{' '}
                        <span className="font-mono-num text-[#b7afa0]">
                          (@{globalData.previousChampion.username})
                        </span>
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-num text-xs font-extrabold text-[#e7cf9e] shrink-0">
                    {globalData.previousChampion.rankPoints} pts
                  </span>
                </div>
              ) : null}

              {/* Rankings List */}
              {loadingGlobal && !globalData ? (
                <div className="rounded-xl border border-[#3a261a] bg-[#130c08] px-4 py-8 text-center text-xs text-[#c7bfb0]">
                  Mengambil papan peringkat {activePeriodMeta.label.toLowerCase()}...
                </div>
              ) : !globalData || globalData.entries.length === 0 ? (
                <div className="rounded-xl border border-[#3a261a] bg-[#130c08] px-4 py-8 text-center space-y-2">
                  <p className="text-xs font-semibold text-[#e7cf9e]">
                    Belum ada pemain terdaftar yang menyelesaikan ronde pada periode ini.
                  </p>
                  <p className="text-[11px] text-[#9e9484]">
                    Mainkan 1 ronde Solo Bot atau Online Mabar dengan akun terdaftar untuk langsung masuk leaderboard!
                  </p>
                </div>
              ) : (
                <div className="space-y-2" data-testid="global-leaderboard-list">
                  {globalData.entries.map((entry) => {
                    const isMe = activeProfile?.userId === entry.userId;
                    const rankBadgeClass =
                      entry.rank === 1
                        ? 'bg-[#e0a42b] text-[#1d120c] border border-[#f5d27a]'
                        : entry.rank === 2
                          ? 'bg-[#cfd6dc] text-[#171b20] border border-white/70'
                          : entry.rank === 3
                            ? 'bg-[#b97441] text-[#1b110c] border border-[#e3a270]'
                            : 'bg-[#2a1a12] text-[#d6cfc2] border border-[#442d1f]';

                    return (
                      <div
                        key={entry.userId}
                        className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                          isMe
                            ? 'border-[#c69032] bg-[#123326]'
                            : entry.rank === 1
                              ? 'border-[#c69032]/70 bg-[#1c140c]'
                              : 'border-[#3a261a] bg-[#130c08]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-mono-num text-xs font-extrabold shrink-0 ${rankBadgeClass}`}
                          >
                            {entry.rank}
                          </span>

                          <PlayerAvatar
                            playerId="p1"
                            avatarId={entry.avatarId}
                            size="sm"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-display font-bold text-sm text-[#fbf8f1] truncate">
                                {entry.displayName}
                              </span>
                              {isMe ? (
                                <span className="rounded px-1.5 py-0.5 bg-[#e0a42b] text-[#1d120c] text-[10px] font-extrabold">
                                  Kamu
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-[#b7afa0] font-mono-num truncate">
                              @{entry.username} • {entry.userId}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-[#9eb2a7]">
                              <span>Winrate {entry.winRate}%</span>
                              <span>•</span>
                              <span>{entry.pureWins}× Menang</span>
                              <span>•</span>
                              <span>
                                {entry.onlineRounds} Online / {entry.soloRounds} Solo
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="block text-[10px] uppercase tracking-wider text-[#b7afa0]">
                            Poin Rank
                          </span>
                          <span className="font-mono-num text-lg font-extrabold text-[#e7cf9e]">
                            {entry.rankPoints}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Current User Position / Guest Sign-up CTA */}
              {activeProfile ? (
                <div className="rounded-xl border border-[#4a3021] bg-[#140c08] px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-[10px] uppercase tracking-wider text-[#b7afa0]">
                      Posisi Kamu ({activePeriodMeta.label})
                    </span>
                    {globalData?.myEntry ? (
                      <p className="text-xs font-bold text-[#b7d9c5]">
                        Peringkat #{globalData.myEntry.rank} dari {globalData.totalAccounts} pemain •{' '}
                        {globalData.myEntry.pureWins} menang ({globalData.myEntry.winRate}% winrate)
                      </p>
                    ) : (
                      <p className="text-xs text-[#c7bfb0]">
                        Belum ada ronde selesai pada periode {activePeriodMeta.label.toLowerCase()}.
                      </p>
                    )}
                  </div>
                  <strong className="font-mono-num text-base font-extrabold text-[#e7cf9e] shrink-0">
                    {globalData?.myEntry ? `${globalData.myEntry.rankPoints} pts` : '0 pts'}
                  </strong>
                </div>
              ) : (
                <div className="rounded-xl border border-[#614729] bg-[#1c130b] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#e7cf9e]">
                      Masih main sebagai Tamu?
                    </p>
                    <p className="text-[11px] text-[#c7bfb0] mt-0.5">
                      Daftar akun gratis agar poin Solo Bot &amp; Online kamu masuk Leaderboard Mingguan, Bulanan &amp; Tahunan!
                    </p>
                  </div>
                  {onOpenProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfile();
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#e0a42b] px-3 py-1.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Daftar / Masuk Akun
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-[#3a261a] bg-[#140c08] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] md:min-h-0 rounded-lg bg-[#e0a42b] px-5 py-2 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
