import { useState } from 'react';
import { Award, Crown, RefreshCw, RotateCcw, Trophy } from 'lucide-react';
import type { GameState } from '../engine/types';
import type { NightRecapSummary, OnlineSpectatorSummary } from '../network/protocol';
import { NightRecapModal } from './NightRecapModal';
import { PlayerAvatar } from './PlayerAvatar';

interface ScoreboardModalProps {
  state: GameState;
  onNextRound: () => void;
  onNewMatch: () => void;
  isOnlineMode?: boolean;
  isOnlineHost?: boolean;
  nightRecap?: NightRecapSummary | null;
  waitingSpectators?: readonly OnlineSpectatorSummary[];
  onRotateLoserMatch?: () => void;
}

export function ScoreboardModal({
  state,
  onNextRound,
  onNewMatch,
  isOnlineMode = false,
  isOnlineHost = false,
  nightRecap = null,
  waitingSpectators = [],
  onRotateLoserMatch,
}: ScoreboardModalProps) {
  const [recapOpen, setRecapOpen] = useState(false);
  const summary = state.lastRoundSummary;
  if (!summary) return null;

  const winner = summary.winnerId
    ? state.players.find((p) => p.id === summary.winnerId)
    : null;
  const nextDealer = state.players.find((p) => p.id === summary.nextDealerId);
  const nextFirstPlayer = state.players.find((p) => p.id === summary.nextFirstPlayerId);
  const nextFirstEntry = summary.scores.find((s) => s.playerId === summary.nextFirstPlayerId);
  const sortedScores = [...summary.scores].sort((a, b) => a.newTotal - b.newTotal);

  const canShowRecap = Boolean(nightRecap && nightRecap.participants.length > 0);
  const nextSpectator = waitingSpectators[0] ?? null;
  const loserCandidate = [...state.players]
    .filter((p) => !p.isBot)
    .sort((a, b) => b.totalScore - a.totalScore || (b.isBute ? 1 : 0) - (a.isBute ? 1 : 0))[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-summary-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 overscroll-contain"
    >
      <div className="w-full max-w-xl max-h-[88dvh] sm:max-h-[92dvh] rounded-t-2xl sm:rounded-2xl border border-[#785c3a] bg-[#1d120c] text-[#f7f2e7] shadow-2xl flex flex-col overflow-hidden anim-sheet-up safe-pb">
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-5 bg-[#123d2d] border-b border-emerald-800/60 flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-xs font-medium text-emerald-200/80">
              Hasil Ronde {summary.roundNumber} • Target Batas {state.targetScore} Poin
            </p>
            <h2
              id="round-summary-title"
              className="mt-1 font-display text-xl sm:text-2xl font-extrabold text-[#fbf8f1] flex items-center gap-2"
            >
              <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-[#e0a42b] shrink-0" aria-hidden="true" />
              {summary.isStalemate
                ? 'Buntu Total (Stalemate)'
                : summary.wonByAllOthersBute
                  ? `${winner?.name} Menang Otomatis!`
                  : `${winner?.name} Menang Murni!`}
            </h2>
            <p className="mt-1 text-xs text-emerald-100/80">
              {summary.isStalemate
                ? 'Semua pemain buntu dalam 1 putaran penuh. Bonus -50 hangus; seluruh sisa kartu & kartu mati dihitung poin.'
                : summary.wonByAllOthersBute
                  ? '3 pemain lainnya terkena Bute di fase pembukaan.'
                  : 'Kartu di tangan habis duluan lewat aksi turun/tempel (-50 poin).'}
            </p>
          </div>
          {canShowRecap ? (
            <button
              type="button"
              onClick={() => setRecapOpen(true)}
              data-testid="open-night-recap-btn"
              className="shrink-0 min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#e0a42b]/70 bg-[#2a1d11] px-2.5 py-1.5 text-xs font-extrabold text-[#f5d07a] hover:bg-[#3a2817] cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" aria-hidden="true" />
              Aib Malam Ini
            </button>
          ) : null}
        </div>

        {/* Scores Table */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6">
          {summary.newlyCrownedRt ? (
            <div
              data-testid="rt-ceremony-banner"
              className="anim-rt-banner mb-4 rounded-xl border-2 border-[#c69032] bg-[#25170e] p-3.5 sm:p-4 relative overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="relative shrink-0 mt-0.5">
                    <PlayerAvatar
                      playerId={summary.newlyCrownedRt.playerId}
                      size="md"
                    />
                    <span
                      aria-hidden="true"
                      className="anim-rt-sway -top-1.5 -right-1.5 absolute w-6 h-6 rounded-full bg-[#e0a42b] text-[#1d120c] border border-[#4a3021] flex items-center justify-center shadow"
                    >
                      <Crown className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-[#e7cf9e]">
                      Pelantikan Ketua RT Baru
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-extrabold text-[#fbf8f1] leading-snug">
                      {summary.newlyCrownedRt.playerName}: {summary.newlyCrownedRt.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#dfd1b5] leading-relaxed">
                      &ldquo;{summary.newlyCrownedRt.quip}&rdquo;
                    </p>
                    <p className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 rounded-md bg-[#160e09] border border-[#4a3021] px-2.5 py-1 text-[11px] font-semibold text-[#e7cf9e]">
                      <span>
                        Tembus{' '}
                        <strong className="font-mono-num text-[#fbf8f1]">
                          {summary.newlyCrownedRt.reachedScore}
                        </strong>{' '}
                        poin
                      </span>
                      <span aria-hidden="true">•</span>
                      <span>Langsung ngocok &amp; semua poin warga reset ke 0!</span>
                    </p>
                  </div>
                </div>

                <div className="anim-rt-stamp shrink-0 self-start sm:self-center rounded-md border-2 border-[#d4a03f] bg-[#3b1812] px-3 py-1.5 text-center shadow-md">
                  <span className="block font-mono-num text-[10px] uppercase tracking-widest text-[#f0c775] font-bold">
                    SK RT-{summary.roundNumber.toString().padStart(2, '0')}
                  </span>
                  <span className="block font-display text-xs sm:text-sm font-extrabold text-[#fbf8f1] tracking-wide">
                    SAH JADI RT!
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {summary.extremeHighlights && summary.extremeHighlights.length > 0 ? (
            <div className="mb-4 space-y-2" data-testid="extreme-highlights-box">
              {summary.extremeHighlights.map((hl) => (
                <div
                  key={`${hl.personaId}-${hl.playerId}`}
                  className={`rounded-xl border p-3 ${
                    hl.personaId === 'ikwan'
                      ? 'border-[#387556] bg-[#0b2719] text-[#d5f0df]'
                      : 'border-[#8a3a2f] bg-[#2a120f] text-[#f5d0c8]'
                  }`}
                >
                  <p className="text-xs font-extrabold">{hl.title}</p>
                  <p className="text-[11px] opacity-90 mt-0.5">{hl.detail}</p>
                </div>
              ))}
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-xl border border-[#3a261a] bg-[#140c08]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#3a261a] text-left text-xs text-amber-200/70">
                  <th className="py-2.5 px-4 font-semibold">Pemain</th>
                  <th className="py-2.5 px-3 font-semibold">Status Ronde</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Ronde Ini</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2b1b12]">
                {sortedScores.map((row) => {
                  const isFixed = summary.fixedDealerId === row.playerId;
                  const isNextDealer = summary.nextDealerId === row.playerId;
                  const statusLabel =
                    row.reason === 'PURE_WIN'
                      ? 'Menang Murni'
                      : row.reason === 'BUTE'
                        ? 'Bute (+50)'
                        : `Sisa ${row.remainingCardsCount} / Mati ${row.deadCardsCount}`;

                  return (
                    <tr key={row.playerId} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-semibold">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar
                            playerId={row.playerId}
                            size="sm"
                            isBute={row.reason === 'BUTE'}
                          />
                          <span>{row.playerName}</span>
                          {isNextDealer ? (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                isFixed
                                  ? 'bg-[#e0a42b] text-[#1d120c]'
                                  : 'bg-amber-900/70 text-amber-200'
                              }`}
                            >
                              <Crown className="w-3 h-3" aria-hidden="true" />
                              {isFixed ? 'Ketua RT' : 'Pengocok Berikutnya'}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-stone-300">{statusLabel}</td>
                      <td
                        className={`py-3 px-3 text-right font-mono-num font-bold ${
                          row.delta < 0
                            ? 'text-[#b7d9c5]'
                            : row.delta >= 50
                              ? 'text-[#e58b83]'
                              : 'text-[#dfd1b5]'
                        }`}
                      >
                        {row.delta > 0 ? `+${row.delta}` : row.delta}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-bold ${
                          (row.preResetTotal ?? row.newTotal) >= state.targetScore
                            ? 'text-[#e58b83]'
                            : row.newTotal < 0
                              ? 'text-[#b7d9c5]'
                              : 'text-[#f2ece0]'
                        }`}
                      >
                        {summary.scoresResetToZero && row.preResetTotal !== undefined ? (
                          <span className="inline-flex items-center justify-end gap-1.5">
                            <span className="text-[11px] font-semibold text-[#9d9280] line-through">
                              {row.preResetTotal}
                            </span>
                            <span className="text-[#e7cf9e]">0</span>
                          </span>
                        ) : (
                          row.newTotal
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Dealer & First Turn Info Callout */}
          <div className="mt-4 rounded-xl bg-[#241710] border border-[#442d1f] px-4 py-3 text-xs text-[#ede5d4] space-y-1.5">
            <div>
              <span className="font-semibold text-[#d4a03f]">Pengocok Ronde {summary.roundNumber + 1}:</span>{' '}
              <span className="font-bold">{nextDealer?.name}</span>
              {summary.scoresResetToZero && summary.newlyCrownedRt ? (
                <span className="text-[#c7bfb0]">
                  {' '}
                  (Ketua RT baru! Langsung mengocok &amp; semua poin di-reset ke 0.)
                </span>
              ) : summary.fixedDealerId ? (
                <span className="text-[#c7bfb0]">
                  {' '}
                  (Masih menjabat Ketua RT sampai ada pemain lain menyentuh {state.targetScore} poin.)
                </span>
              ) : (
                <span className="text-[#c7bfb0]">
                  {' '}
                  (Akumulasi poin tertinggi di fase normal.)
                </span>
              )}
            </div>

            {nextFirstPlayer ? (
              <div className="pt-1 border-t border-[#3a261a]">
                <span className="font-semibold text-[#b7d9c5]">
                  Jalan Duluan Ronde {summary.roundNumber + 1}:
                </span>{' '}
                <span className="font-bold">{nextFirstPlayer.name}</span>
                <span className="text-[#c7bfb0]">
                  {' '}
                  (Poin ronde ini paling kecil:{' '}
                  <strong className="font-mono-num text-[#f2ece0]">
                    {nextFirstEntry && nextFirstEntry.delta > 0
                      ? `+${nextFirstEntry.delta}`
                      : nextFirstEntry?.delta ?? 0}
                  </strong>
                  {nextFirstEntry?.reason === 'PURE_WIN' ? ' • Menang Murni' : ''}.)
                </span>
              </div>
            ) : null}
          </div>

          {/* Kalah Gantian Info for 5+ Tongkrongan */}
          {isOnlineMode && nextSpectator && loserCandidate ? (
            <div
              data-testid="kalah-gantian-callout"
              className="mt-3 rounded-xl border border-[#c69032]/70 bg-[#291b10] px-4 py-2.5 text-xs text-[#f5dfb4] flex items-center justify-between gap-2"
            >
              <span>
                🔄 <strong>Kalah Gantian siap:</strong> <strong>{loserCandidate.name}</strong>{' '}
                (skor paling tinggi) ↔ <strong>{nextSpectator.name}</strong> dari bangku penonton
              </span>
            </div>
          ) : null}

          {/* Actions */}
          <div className="mt-4 sm:mt-5 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onNewMatch}
              className="w-full sm:w-auto min-h-[44px] md:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg border border-[#4a3021] bg-[#2a1a12] px-4 py-2.5 text-sm font-semibold text-stone-200 hover:bg-[#382318] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              {isOnlineMode ? 'Keluar Room' : 'Reset Skor (Match Baru)'}
            </button>

            {isOnlineMode && !isOnlineHost ? (
              <span className="text-xs font-semibold text-[#e7cf9e] text-center sm:text-right py-2">
                Menunggu Host memulai Ronde {summary.roundNumber + 1}…
              </span>
            ) : (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                {isOnlineMode && isOnlineHost && nextSpectator && onRotateLoserMatch ? (
                  <button
                    type="button"
                    onClick={onRotateLoserMatch}
                    data-testid="rotate-loser-btn"
                    className="w-full sm:w-auto min-h-[44px] md:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#e05b4f] bg-[#4a1814] px-3.5 py-2.5 text-xs sm:text-sm font-extrabold text-[#ffd7d2] hover:bg-[#61211c] cursor-pointer shadow-md"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Kalah Gantian ({nextSpectator.name})
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onNextRound}
                  data-testid="next-round-btn"
                  className="w-full sm:w-auto min-h-[44px] md:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#e0a42b] px-5 py-2.5 text-sm font-bold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
                >
                  Lanjut Ronde {summary.roundNumber + 1}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <NightRecapModal
        isOpen={recapOpen}
        recap={nightRecap}
        onClose={() => setRecapOpen(false)}
      />
    </div>
  );
}
