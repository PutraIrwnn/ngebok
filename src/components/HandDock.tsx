import { useRef } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  Crown,
  Layers,
  ShieldAlert,
  Skull,
  XCircle,
} from 'lucide-react';
import { getSuitGlyph, type HandSortMode } from '../engine/sort';
import type {
  Card,
  GamePhase,
  PlayerState,
  RunPlacement,
} from '../engine/types';
import { runValueToLabel } from '../engine/validator';
import type { EmoteId, TableEmote } from '../network/emotes';
import type { AvatarId } from '../profile/profileStore';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayingCard } from './PlayingCard';
import {
  EmoteBubble,
  EmotePickerButton,
  QuickChatButton,
  TomatoSplatOverlay,
} from './TableSocialControls';

export interface PendingPlacementChoice {
  kind: 'OPEN_RUN' | 'NEW_RUN' | 'LAY_OFF_RUN';
  meldId?: string;
  placements: RunPlacement[];
}

interface HandDockProps {
  player: PlayerState;
  avatarId?: AvatarId;
  phase: GamePhase;
  isDealing: boolean;
  dealCycleKey: number;
  isMyTurn: boolean;
  isDealer: boolean;
  isFixedDealer: boolean;
  targetScore: number;
  sortedHand: Card[];
  sortMode: HandSortMode;
  selectedIds: Set<string>;
  pendingPlacement: PendingPlacementChoice | null;
  statusMessage: string | null;
  isErrorStatus: boolean;
  onToggleCard: (cardId: string) => void;
  onClearSelection: () => void;
  onToggleSort: () => void;
  onCancelPlacement: () => void;
  onConfirmPlacement: (startVal: number) => void;
  onSubmitOpening: () => void;
  onDeclareBute: () => void;
  onSubmitNewRun: () => void;
  onSubmitNewSet: () => void;
  onDiscardDead: () => void;
  activeEmote?: { emote: TableEmote; key: number } | null;
  onSendEmote?: (emoteId: EmoteId) => void;
  onSendChat?: (text: string) => void;
  tomatoAiming?: boolean;
  onToggleTomatoAim?: () => void;
  onThrowTomatoSelfSeat?: () => void;
  tomatoImpact?: boolean;
  tomatoStainKey?: number | null;
  isSpectator?: boolean;
  spectatorName?: string;
}

export function HandDock({
  player,
  avatarId,
  phase,
  isDealing,
  dealCycleKey,
  isMyTurn,
  isDealer,
  isFixedDealer,
  targetScore,
  sortedHand,
  sortMode,
  selectedIds,
  pendingPlacement,
  statusMessage,
  isErrorStatus,
  onToggleCard,
  onClearSelection,
  onToggleSort,
  onCancelPlacement,
  onConfirmPlacement,
  onSubmitOpening,
  onDeclareBute,
  onSubmitNewRun,
  onSubmitNewSet,
  onDiscardDead,
  activeEmote = null,
  onSendEmote,
  onSendChat,
  tomatoAiming = false,
  onToggleTomatoAim,
  onThrowTomatoSelfSeat,
  tomatoImpact = false,
  tomatoStainKey = null,
  isSpectator = false,
  spectatorName,
}: HandDockProps) {
  const selectedCount = selectedIds.size;
  const swipeRef = useRef<{
    active: boolean;
    dragging: boolean;
    startX: number;
    startY: number;
    startCardId: string | null;
    visited: Set<string>;
  }>({
    active: false,
    dragging: false,
    startX: 0,
    startY: 0,
    startCardId: null,
    visited: new Set(),
  });
  const suppressNextClickRef = useRef(false);

  const canInteractCards = !isDealing && !player.isBute && phase !== 'ROUND_OVER';

  // Android-first overlap: fits 21 cards into 2 clean rows on 390px Portrait and 1 row on Desktop & Landscape
  const cardGapClass =
    sortedHand.length >= 18
      ? '-ml-[17px] sm:-ml-[16px] lg:-ml-4 xl:-ml-2.5 compact-land:!-ml-[17px]'
      : sortedHand.length >= 13
        ? '-ml-3 sm:-ml-2.5 lg:-ml-3 xl:-ml-1.5 compact-land:!-ml-[12px]'
        : sortedHand.length >= 9
          ? '-ml-1.5 lg:-ml-2 xl:-ml-0.5 compact-land:!-ml-1.5'
          : 'ml-0.5 lg:ml-1 compact-land:!ml-0.5';

  const handleCardPointerDown = (cardId: string, e: React.PointerEvent) => {
    if (!canInteractCards || e.button > 0) return;
    swipeRef.current = {
      active: true,
      dragging: false,
      startX: e.clientX,
      startY: e.clientY,
      startCardId: cardId,
      visited: new Set(),
    };
  };

  const handleRailPointerMove = (e: React.PointerEvent) => {
    const swipe = swipeRef.current;
    if (!swipe.active || !swipe.startCardId || !canInteractCards) return;

    const dx = Math.abs(e.clientX - swipe.startX);
    const dy = Math.abs(e.clientY - swipe.startY);
    if (!swipe.dragging) {
      if (dx < 16 || dy > 28) return;
      swipe.dragging = true;
      swipe.visited.add(swipe.startCardId);
      onToggleCard(swipe.startCardId);
    }

    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const cardEl = hit?.closest('[data-hand-card-id]') as HTMLElement | null;
    const hitId = cardEl?.dataset.handCardId;
    if (hitId && !swipe.visited.has(hitId)) {
      swipe.visited.add(hitId);
      onToggleCard(hitId);
    }
  };

  const finishSwipe = () => {
    if (swipeRef.current.dragging) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }
    swipeRef.current.active = false;
    swipeRef.current.dragging = false;
    swipeRef.current.startCardId = null;
  };

  const handleCardTap = (cardId: string) => {
    if (suppressNextClickRef.current) return;
    onToggleCard(cardId);
  };

  const statusPillLabel = isDealing
    ? 'Membagi kartu...'
    : player.isBute
      ? 'Kena Bute'
      : isMyTurn
        ? phase === 'OPENING'
          ? 'Buka Seri'
          : 'Giliranmu'
        : 'Menunggu';

  return (
    <section
      aria-label="Kartu Tangan dan Aksi Pemain"
      className="relative wood-bezel border-t px-2.5 sm:px-4 pt-1.5 pb-1.5 safe-pb safe-px compact-land:!pt-1 compact-land:!pb-0.5 shadow-[0_-8px_24px_rgba(0,0,0,0.45)] shrink-0"
    >
      {/* Floating validation error toast only when an illegal play is attempted */}
      {statusMessage && isErrorStatus ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="feedback-banner"
          className="absolute -top-11 left-1/2 -translate-x-1/2 z-40 max-w-[92vw] rounded-xl border border-[#8e413b] bg-[#361715]/95 px-3 py-1.5 text-xs font-semibold text-[#f0b4ae] shadow-xl flex items-center gap-2 whitespace-nowrap truncate"
        >
          <AlertCircle className="w-3.5 h-3.5 text-[#f0b4ae] shrink-0" aria-hidden="true" />
          <span className="truncate">{statusMessage}</span>
        </div>
      ) : null}

      <div className="max-w-[1440px] mx-auto flex flex-col gap-1 compact-land:gap-0.5">
        {/* Thumb-Reachable Single Action & Identity Strip */}
        <div className="flex flex-wrap sm:flex-nowrap compact-land:!flex-nowrap items-center justify-between gap-1.5 compact-land:gap-1">
          {/* Left: Player Avatar, Score & Utility Controls */}
          <div
            className={`relative flex items-center gap-1.5 sm:gap-2.5 min-w-0 rounded-xl px-1 py-0.5 transition-colors ${
              tomatoImpact
                ? 'anim-tomato-impact bg-[#3c1512]/70 ring-1 ring-[#e05b4f]/80'
                : isSpectator && tomatoAiming
                  ? 'bg-[#2a1412]/90 ring-2 ring-[#ff6b5b]/80'
                  : ''
            }`}
          >
            {tomatoStainKey !== null ? (
              <TomatoSplatOverlay key={tomatoStainKey} testId={`tomato-splat-${player.id}`} />
            ) : null}

            {isSpectator && tomatoAiming && onThrowTomatoSelfSeat ? (
              <button
                type="button"
                onClick={onThrowTomatoSelfSeat}
                data-testid={`throw-tomato-${player.id}`}
                aria-label={`Lempar tomat ke ${player.name}`}
                className="absolute inset-0 z-30 rounded-xl bg-[#4a1510]/35 hover:bg-[#611c16]/50 cursor-crosshair flex items-center justify-end pr-1"
              >
                <span className="rounded-full bg-[#d93226] border border-[#ffb4ab] px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow">
                  🎯 🍅
                </span>
              </button>
            ) : null}

            {activeEmote ? (
              <div
                key={activeEmote.key}
                className="pointer-events-none absolute -top-10 left-0 z-50"
              >
                <EmoteBubble emote={activeEmote.emote} testId={`seat-emote-${player.id}`} />
              </div>
            ) : null}

            <div className="shrink-0 compact-land:scale-90 compact-land:origin-left">
              <PlayerAvatar
                playerId={player.id}
                avatarId={avatarId}
                size="sm"
                isBute={player.isBute}
                isActive={isMyTurn && !player.isBute}
              />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-extrabold text-xs sm:text-sm compact-land:text-xs text-[#f2ece0] truncate max-w-[90px] sm:max-w-[140px]">
                  {player.name}
                </span>

                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                    isMyTurn && !player.isBute && !isDealing
                      ? 'bg-[#c69032] text-[#1a110b]'
                      : 'bg-[#261a12] text-[#c7bfb0] border border-[#523d27]'
                  }`}
                >
                  {statusPillLabel}
                </span>

                {isDealer ? (
                  <span
                    className={`hidden sm:inline-flex compact-land:!inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                      isFixedDealer
                        ? 'bg-[#e0a42b] text-[#1a110b]'
                        : 'bg-[#2a1d11] text-[#e7cf9e] border border-[#785c3a]'
                    }`}
                  >
                    <Crown className="w-2.5 h-2.5" aria-hidden="true" />
                    {isFixedDealer ? 'RT' : 'Kocok'}
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2 text-[11px] compact-land:text-[10px] text-[#c7bfb0] whitespace-nowrap leading-tight">
                <span>
                  <strong
                    data-testid="human-score"
                    className={`font-mono-num ${
                      player.totalScore >= targetScore
                        ? 'text-[#f0b4ae]'
                        : player.totalScore < 0
                          ? 'text-[#b7d9c5]'
                          : 'text-[#f2ece0]'
                    }`}
                  >
                    {player.totalScore}
                  </strong>
                  <span className="text-[#9e9484]">/{targetScore}p</span>
                </span>
                <span className="hidden sm:inline text-[#9e9484]">• {player.hand.length} kartu</span>
                {player.deadCards.length > 0 ? (
                  <span
                    className="inline-flex items-center gap-0.5 text-[#f0b4ae]"
                    title="Kartu Mati"
                  >
                    <Skull className="w-3 h-3" aria-hidden="true" />
                    <span className="font-mono-num font-bold">{player.deadCards.length}</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Right: Contextual Thumb Action Buttons */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 compact-land:!gap-1 overflow-x-auto no-scrollbar shrink-0 max-w-full">
            {onSendEmote ? <EmotePickerButton onSendEmote={onSendEmote} /> : null}
            {onSendChat ? <QuickChatButton onSendChat={onSendChat} /> : null}
            {onToggleTomatoAim ? (
              <button
                type="button"
                onClick={onToggleTomatoAim}
                data-testid="tomato-mode-btn"
                aria-pressed={tomatoAiming}
                aria-label={
                  tomatoAiming
                    ? 'Batalkan mode lempar tomat'
                    : 'Lempar tomat ke profil pemain lain'
                }
                title={tomatoAiming ? 'Batal lempar tomat' : 'Lempar Tomat ke Pemain'}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 min-h-[44px] md:min-h-[34px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 text-xs font-semibold cursor-pointer touch-manipulation shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e05b4f] ${
                  tomatoAiming
                    ? 'border-[#ff6b5b] bg-[#5c1c16] text-[#ffd7d2] ring-1 ring-[#ff6b5b]/70'
                    : 'border-[#785c3a] bg-[#261912] text-[#ede5d4] hover:bg-[#3a1c18] hover:border-[#b8463e]'
                }`}
              >
                <span className="text-sm leading-none" aria-hidden="true">
                  🍅
                </span>
                <span className="hidden sm:inline compact-land:hidden">
                  {tomatoAiming ? 'Batal' : 'Tomat'}
                </span>
              </button>
            ) : null}

            {!isSpectator ? (
              <button
                type="button"
                onClick={onToggleSort}
                data-testid="sort-hand-btn"
                className="inline-flex items-center gap-1 rounded-lg border border-[#785c3a] bg-[#261912] px-2.5 sm:px-3 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 text-xs compact-land:text-[11px] font-semibold text-[#ede5d4] hover:bg-[#332219] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b]"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#e0a42b]" aria-hidden="true" />
                <span className="hidden md:inline compact-land:!hidden">
                  {sortMode === 'DEALT'
                    ? 'Urut: Acak (Asli)'
                    : sortMode === 'SUIT'
                      ? 'Urut: Kembang'
                      : 'Urut: Angka'}
                </span>
                <span className="md:hidden compact-land:!inline">
                  {sortMode === 'DEALT' ? 'Acak' : sortMode === 'SUIT' ? 'Kembang' : 'Angka'}
                </span>
              </button>
            ) : null}

            {!isSpectator && selectedCount > 0 && !pendingPlacement ? (
              <button
                type="button"
                onClick={onClearSelection}
                className="inline-flex items-center gap-1 rounded-lg border border-[#785c3a] bg-[#261912] px-2.5 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 text-xs compact-land:text-[11px] font-semibold text-[#e7cf9e] hover:bg-[#332219] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b]"
              >
                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>({selectedCount})</span>
              </button>
            ) : null}

            {/* Ambiguous Wildcard End Picker */}
            {pendingPlacement ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-[#c69032] bg-[#261a10] px-2 py-1 compact-land:py-0.5 shrink-0">
                <span className="text-[11px] text-[#e7cf9e] font-semibold whitespace-nowrap">Pilih:</span>
                {pendingPlacement.placements.map((pl) => (
                  <button
                    key={pl.startVal}
                    type="button"
                    onClick={() => onConfirmPlacement(pl.startVal)}
                    data-testid={`placement-choice-${pl.startVal}`}
                    className="rounded bg-[#c69032] px-2.5 min-h-[36px] compact-land:!min-h-[26px] text-xs compact-land:text-[11px] font-bold text-[#1a110b] hover:bg-[#e0a42b] cursor-pointer whitespace-nowrap"
                  >
                    {runValueToLabel(pl.startVal)}–{runValueToLabel(pl.endVal)} {getSuitGlyph(pl.suit)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onCancelPlacement}
                  className="text-xs text-[#c7bfb0] hover:text-[#f2ece0] px-2 min-h-[36px] compact-land:!min-h-[26px] cursor-pointer whitespace-nowrap"
                >
                  Batal
                </button>
              </div>
            ) : null}

            {/* PHASE: OPENING ACTIONS */}
            {!isSpectator && !isDealing && !pendingPlacement && phase === 'OPENING' && isMyTurn && !player.isBute ? (
              <>
                <button
                  type="button"
                  disabled={selectedCount < 4}
                  onClick={onSubmitOpening}
                  data-testid="open-run-btn"
                  className={`inline-flex items-center gap-1 rounded-lg px-3 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2.5 text-xs compact-land:text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] ${
                    selectedCount >= 4
                      ? 'bg-[#c69032] text-[#1a110b] hover:bg-[#e0a42b] cursor-pointer'
                      : 'bg-[#1c130e] text-[#9e9484] border border-[#523d27] cursor-not-allowed'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Buka ({selectedCount})
                </button>

                <button
                  type="button"
                  onClick={onDeclareBute}
                  data-testid="declare-bute-btn"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#8e413b] bg-[#4a1e1b] px-3 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 text-xs compact-land:text-[11px] font-bold text-[#f2d0cd] hover:bg-[#5c2622] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b]"
                >
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Bute<span className="hidden sm:inline compact-land:!hidden"> (+50)</span>
                </button>
              </>
            ) : null}

            {/* PHASE: PLAYING ACTIONS */}
            {!isSpectator && !isDealing && !pendingPlacement && phase === 'PLAYING' && isMyTurn && !player.isBute ? (
              <>
                <button
                  type="button"
                  disabled={selectedCount < 3}
                  onClick={onSubmitNewRun}
                  data-testid="new-run-btn"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 sm:px-3 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 text-xs compact-land:text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] ${
                    selectedCount >= 3
                      ? 'bg-[#1e5a42] text-[#f2ece0] border border-[#529274] hover:bg-[#256d50] cursor-pointer'
                      : 'bg-[#1c130e] text-[#9e9484] border border-[#523d27] cursor-not-allowed'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  Seri
                </button>

                <button
                  type="button"
                  disabled={selectedCount < 3}
                  onClick={onSubmitNewSet}
                  data-testid="new-set-btn"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 sm:px-3 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 text-xs compact-land:text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] ${
                    selectedCount >= 3
                      ? 'bg-[#1e5a42] text-[#f2ece0] border border-[#529274] hover:bg-[#256d50] cursor-pointer'
                      : 'bg-[#1c130e] text-[#9e9484] border border-[#523d27] cursor-not-allowed'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  Kembar
                </button>

                <button
                  type="button"
                  disabled={selectedCount !== 1}
                  onClick={onDiscardDead}
                  data-testid="discard-dead-btn"
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 sm:px-3 min-h-[44px] md:min-h-[36px] compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 text-xs compact-land:text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] ${
                    selectedCount === 1
                      ? 'bg-[#8f332c] text-[#f7f1e3] border border-[#c06058] hover:bg-[#a63d35] cursor-pointer'
                      : 'bg-[#1c130e] text-[#9e9484] border border-[#523d27] cursor-not-allowed'
                  }`}
                >
                  <Skull className="w-3.5 h-3.5" aria-hidden="true" />
                  Buang<span className="hidden sm:inline compact-land:!hidden"> Mati</span>
                </button>
              </>
            ) : null}
          </div>
        </div>

        {/* 21-Card Hand Rail (or Spectator Pinggir Meja Banner when isSpectator) */}
        {isSpectator ? (
          <div
            data-testid="spectator-dock-bar"
            className="flex items-center justify-center py-3.5 sm:py-5 px-3 text-center rounded-xl border border-[#785c3a]/70 bg-[#140c08]/90 my-1"
          >
            <p className="text-xs sm:text-sm text-[#f3dfb6] font-medium max-w-xl">
              👀 <strong className="text-[#e0a42b]">Mode Penonton ({spectatorName || 'Tamu'})</strong>{' '}
              — Kartu pemain disembunyikan agar adil. Kamu tetap bisa{' '}
              <strong>Voice Chat, Kirim Emote, Ketik Chat &amp; Lempar Tomat 🍅</strong>! Setelah match selesai, kamu turun lewat <strong>Kalah Gantian</strong>.
            </p>
          </div>
        ) : (
          <div
            data-testid="human-hand"
          onPointerMove={handleRailPointerMove}
          onPointerUp={finishSwipe}
          onPointerCancel={finishSwipe}
          onPointerLeave={finishSwipe}
          className="relative flex items-end justify-center compact-land:justify-start pt-2 lg:pt-4 pb-0.5 compact-land:!pt-2 compact-land:!pb-0.5 min-h-[82px] lg:min-h-[120px] compact-land:!min-h-[68px] overflow-x-hidden compact-land:!overflow-x-auto no-scrollbar touch-pan-y"
        >
          {sortedHand.length === 0 ? (
            <p className="text-xs sm:text-sm text-[#c7bfb0] italic py-4 lg:py-6 compact-land:!py-2 text-center w-full">
              {player.isBute
                ? 'Kamu terkena Bute di ronde ini. Menunggu pemain lain menyelesaikan ronde.'
                : 'Semua kartu di tanganmu sudah habis.'}
            </p>
          ) : (
            <div className="flex flex-wrap lg:flex-nowrap compact-land:!flex-nowrap compact-land:mx-auto compact-land:w-max items-end justify-center gap-y-1 px-1.5 lg:px-5 compact-land:!px-1 max-w-full compact-land:max-w-none">
              {sortedHand.map((card, idx) => {
                const isSelected = selectedIds.has(card.id);
                const center = (sortedHand.length - 1) / 2;
                const offset = idx - center;
                const fanAngle = isSelected
                  ? 0
                  : Math.max(-5, Math.min(5, offset * 0.42));
                const fanDropY = isSelected ? 0 : Math.min(8, Math.abs(offset) * 0.6);

                return (
                  <div
                    key={`${dealCycleKey}-${card.id}`}
                    data-hand-card-id={card.id}
                    onPointerDown={(e) => handleCardPointerDown(card.id, e)}
                    className={`${idx === 0 ? '' : cardGapClass} card-spring max-lg:!transform-none ${
                      !isDealing ? 'anim-hand-arrive' : 'opacity-0'
                    }`}
                    style={{
                      zIndex: isSelected ? 30 + idx : idx + 1,
                      animationDelay: !isDealing ? `${Math.min(idx * 10, 180)}ms` : undefined,
                      transform: `rotate(${fanAngle.toFixed(2)}deg) translateY(${fanDropY.toFixed(1)}px)`,
                    }}
                  >
                    <PlayingCard
                      card={card}
                      size="md"
                      selected={isSelected}
                      dimmed={player.isBute || (!isMyTurn && !isDealing)}
                      interactive={canInteractCards}
                      onClick={() => handleCardTap(card.id)}
                    />
                  </div>
                );
              })}
            </div>
          )}
          </div>
        )}
      </div>
    </section>
  );
}
