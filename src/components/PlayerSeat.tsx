import { memo, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Cpu, Crown, Mic, Radio, ShieldAlert, Skull } from 'lucide-react';
import { getBotAvatarId } from '../engine/botPersonalities';
import type { GamePhase, PlayerState } from '../engine/types';
import type { TableEmote } from '../network/emotes';
import type { MicMode } from '../network/protocol';
import type { AvatarId } from '../profile/profileStore';
import { PlayerAvatar } from './PlayerAvatar';
import { EmoteBubble, TomatoSplatOverlay } from './TableSocialControls';

interface PlayerSeatProps {
  player: PlayerState;
  avatarId?: AvatarId;
  phase: GamePhase;
  isCurrentTurn: boolean;
  isDealer: boolean;
  isFixedDealer: boolean;
  targetScore: number;
  position: 'top' | 'left' | 'right';
  thinkingLabel?: string;
  isOffline?: boolean;
  aiControlled?: boolean;
  aiTakeoverReason?: 'OFFLINE' | 'AFK' | null;
  activeEmote?: { emote: TableEmote; key: number } | null;
  voiceMode?: MicMode;
  isSpeaking?: boolean;
  tomatoTargetMode?: boolean;
  tomatoImpact?: boolean;
  tomatoStainKey?: number | null;
  turnStartedAt?: number | null;
  turnTimeoutMs?: number | null;
  onInspectPlayer?: () => void;
  onThrowTomato?: () => void;
}

export const PlayerSeat = memo(function PlayerSeat({
  player,
  avatarId,
  phase,
  isCurrentTurn,
  isDealer,
  isFixedDealer,
  targetScore,
  position,
  thinkingLabel,
  isOffline = false,
  aiControlled = false,
  aiTakeoverReason = null,
  activeEmote = null,
  voiceMode = 'OFF',
  isSpeaking = false,
  tomatoTargetMode = false,
  tomatoImpact = false,
  tomatoStainKey = null,
  turnStartedAt = null,
  turnTimeoutMs = null,
  onInspectPlayer,
  onThrowTomato,
}: PlayerSeatProps) {
  const isOpeningThinking =
    phase === 'OPENING' && !player.hasOpened && !player.isBute;
  const isHighlighted =
    !player.isBute &&
    ((phase === 'PLAYING' && isCurrentTurn) || isOpeningThinking);

  const trackTurnTimer = Boolean(isHighlighted && !player.isBot && !aiControlled && turnStartedAt);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!trackTurnTimer || !turnStartedAt) {
      setElapsedMs(0);
      return;
    }
    const update = () => {
      setElapsedMs(Math.max(0, Date.now() - turnStartedAt));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [trackTurnTimer, turnStartedAt]);

  const elapsedSec = Math.floor(elapsedMs / 1000);
  const isSlowThinking = trackTurnTimer && elapsedSec >= 25;
  const timerPct =
    trackTurnTimer && turnTimeoutMs && turnTimeoutMs > 0
      ? Math.min(100, Math.round((elapsedMs / turnTimeoutMs) * 100))
      : Math.min(100, Math.round((elapsedMs / 90_000) * 100));

  const cardCount = player.hand.length;
  const displayName = player.name.replace(/^Bot\s+/i, '');
  const isTopSeat = position === 'top';

  const containerClass = isTopSeat
    ? 'w-full md:w-auto md:min-w-[210px] md:max-w-[340px] compact-land:!w-auto compact-land:max-w-[320px] rounded-xl md:rounded-full'
    : 'w-full md:w-full compact-land:!w-[108px] rounded-xl compact-land:!rounded-xl';

  const surfaceClass = tomatoImpact
    ? 'anim-tomato-impact bg-[#3c1512]/95 border-[#e05b4f] ring-2 ring-[#e05b4f]/80 shadow-lg'
    : tomatoTargetMode
      ? 'bg-[#2a1412]/95 border-[#ff6b5b] ring-2 ring-[#ff6b5b]/80 shadow-[0_0_16px_rgba(255,107,91,0.35)]'
      : isSlowThinking
        ? 'bg-[#291b0d]/95 border-[#f59e0b] ring-2 ring-[#f59e0b]/75 shadow-[0_0_14px_rgba(245,158,11,0.35)]'
        : player.isBute
          ? 'bg-[#1a1111]/85 border-[#692f2b] opacity-85'
          : phase === 'PLAYING' && isCurrentTurn
            ? 'bg-[#13382a]/95 border-[#c69032] shadow-md'
            : isOpeningThinking
              ? 'bg-[#0f2b20]/90 border-[#785c3a]'
              : 'bg-[#0a2118]/90 border-[#427c61]';

  const emoteAnchorClass =
    position === 'top'
      ? 'top-full mt-1.5 left-1/2 -translate-x-1/2'
      : position === 'left'
        ? 'top-full mt-1.5 left-0 md:top-auto md:bottom-full md:mb-1.5 md:mt-0 compact-land:top-full compact-land:bottom-auto compact-land:mt-1 compact-land:mb-0'
        : 'top-full mt-1.5 right-0 md:top-auto md:bottom-full md:mb-1.5 md:mt-0 compact-land:top-full compact-land:bottom-auto compact-land:mt-1 compact-land:mb-0';

  return (
    <div
      data-testid={`seat-${player.id}`}
      className={`relative ${containerClass} border px-2 py-1.5 sm:px-3 sm:py-1.5 compact-land:!px-2 compact-land:!py-1 transition-colors duration-200 min-w-0 ${surfaceClass}`}
    >
      {tomatoStainKey !== null ? (
        <TomatoSplatOverlay key={tomatoStainKey} testId={`tomato-splat-${player.id}`} />
      ) : null}

      {tomatoTargetMode && onThrowTomato ? (
        <button
          type="button"
          onClick={onThrowTomato}
          data-testid={`throw-tomato-${player.id}`}
          aria-label={`Lempar tomat ke ${player.name}`}
          title={`Klik untuk lempar tomat ke ${player.name}`}
          className="absolute inset-0 z-30 rounded-[inherit] bg-[#4a1510]/30 hover:bg-[#611c16]/45 cursor-crosshair touch-manipulation flex items-start justify-end p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd7d2]"
        >
          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#d93226] border border-[#ffb4ab] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-extrabold text-white shadow-md">
            🎯 🍅
          </span>
        </button>
      ) : null}

      {activeEmote ? (
        <div
          key={activeEmote.key}
          className={`pointer-events-none absolute z-40 ${emoteAnchorClass}`}
        >
          <EmoteBubble emote={activeEmote.emote} testId={`seat-emote-${player.id}`} />
        </div>
      ) : null}

      <div
        className={
          isTopSeat
            ? 'flex flex-col md:flex-row compact-land:!flex-row items-stretch md:items-center compact-land:!items-center justify-between gap-1 md:gap-2.5'
            : 'flex flex-col items-stretch justify-between gap-1'
        }
      >
        {/* Identity row: Avatar + Full Name (clickable to view player profile in Online rooms) */}
        {onInspectPlayer ? (
          <button
            type="button"
            onClick={onInspectPlayer}
            data-testid={`seat-profile-${player.id}`}
            title={`Lihat profil & tambah teman ${player.name}`}
            aria-label={`Lihat profil ${player.name}`}
            className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-90 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032]"
          >
            <div className="shrink-0 scale-90 md:scale-100 compact-land:scale-90 origin-left">
              <PlayerAvatar
                playerId={player.id}
                avatarId={avatarId ?? getBotAvatarId(player.botPersonaId)}
                size="sm"
                isBute={player.isBute}
                isActive={isHighlighted}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                {isHighlighted ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#e0a42b] shrink-0"
                    aria-hidden="true"
                  />
                ) : null}
                <span className="font-display font-bold text-[11px] sm:text-[13px] compact-land:!text-[11px] text-[#f2ece0] truncate underline-offset-2 hover:underline">
                  <span className="lg:hidden">{displayName}</span>
                  <span className="hidden lg:inline">{player.name}</span>
                </span>
              </div>

              {isTopSeat ? (
                <div className="hidden md:flex compact-land:!flex items-center gap-1.5 text-[10px] sm:text-[11px] compact-land:text-[10px] text-[#c2cfc7] whitespace-nowrap leading-tight">
                  <strong
                    className={`font-mono-num ${
                      player.totalScore >= targetScore
                        ? 'text-[#f0b4ae]'
                        : player.totalScore < 0
                          ? 'text-[#b7d9c5]'
                          : 'text-[#e7cf9e]'
                    }`}
                  >
                    {player.totalScore}p
                  </strong>
                  {player.deadCards.length > 0 ? (
                    <span
                      className="inline-flex items-center gap-0.5 text-[#f0b4ae]"
                      title="Kartu Mati"
                    >
                      <Skull className="w-2.5 h-2.5" aria-hidden="true" />
                      <span className="font-mono-num">{player.deadCards.length}</span>
                    </span>
                  ) : null}
                  {isHighlighted && thinkingLabel ? (
                    <span className="hidden lg:inline text-[#d4a03f] truncate max-w-[96px]">
                      · {thinkingLabel}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <div className="shrink-0 scale-90 md:scale-100 compact-land:scale-90 origin-left">
              <PlayerAvatar
                playerId={player.id}
                avatarId={avatarId ?? getBotAvatarId(player.botPersonaId)}
                size="sm"
                isBute={player.isBute}
                isActive={isHighlighted}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                {isHighlighted ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#e0a42b] shrink-0"
                    aria-hidden="true"
                  />
                ) : null}
                <span className="font-display font-bold text-[11px] sm:text-[13px] compact-land:!text-[11px] text-[#f2ece0] truncate">
                  <span className="lg:hidden">{displayName}</span>
                  <span className="hidden lg:inline">{player.name}</span>
                </span>
              </div>

              {isTopSeat ? (
                <div className="hidden md:flex compact-land:!flex items-center gap-1.5 text-[10px] sm:text-[11px] compact-land:text-[10px] text-[#c2cfc7] whitespace-nowrap leading-tight">
                  <strong
                    className={`font-mono-num ${
                      player.totalScore >= targetScore
                        ? 'text-[#f0b4ae]'
                        : player.totalScore < 0
                          ? 'text-[#b7d9c5]'
                          : 'text-[#e7cf9e]'
                    }`}
                  >
                    {player.totalScore}p
                  </strong>
                  {player.deadCards.length > 0 ? (
                    <span
                      className="inline-flex items-center gap-0.5 text-[#f0b4ae]"
                      title="Kartu Mati"
                    >
                      <Skull className="w-2.5 h-2.5" aria-hidden="true" />
                      <span className="font-mono-num">{player.deadCards.length}</span>
                    </span>
                  ) : null}
                  {isHighlighted && thinkingLabel ? (
                    <span className="hidden lg:inline text-[#d4a03f] truncate max-w-[96px]">
                      · {thinkingLabel}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* Status + Compact Card Count Pill */}
        <div
          className={`flex items-center gap-1 shrink-0 ${
            isTopSeat ? 'justify-between md:justify-end compact-land:!justify-end' : 'justify-between'
          }`}
        >
          <strong
            className={`${
              isTopSeat ? 'md:hidden compact-land:!hidden' : 'inline'
            } font-mono-num text-[10px] sm:text-[11px] leading-none ${
              player.totalScore >= targetScore
                ? 'text-[#f0b4ae]'
                : player.totalScore < 0
                  ? 'text-[#b7d9c5]'
                  : 'text-[#e7cf9e]'
            }`}
          >
            {player.totalScore}p
          </strong>

          <div className="flex items-center gap-1">
          {player.hazriCheatUsedThisRound ? (
            <span
              title="Trik Curang Hazri: menyelipkan Joker ke-5"
              className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#421511] text-[#f9d79b] border border-[#b8463e] text-[9px] font-extrabold"
            >
              JK×5
            </span>
          ) : null}

          {isDealer ? (
            <span
              title={isFixedDealer ? 'Ketua RT (langsung kocok)' : 'Pengocok Ronde Ini'}
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                isFixedDealer
                  ? 'bg-[#c69032] text-[#1a110b]'
                  : 'bg-[#2a1d11] text-[#e7cf9e] border border-[#785c3a]'
              }`}
            >
              <Crown className="w-2.5 h-2.5" aria-hidden="true" />
              <span className="hidden sm:inline compact-land:hidden">
                {isFixedDealer ? 'RT' : 'Kocok'}
              </span>
            </span>
          ) : null}

          {player.isBute ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#361715] text-[#f0b4ae] border border-[#8e413b] text-[9px] font-bold">
              <ShieldAlert className="w-2.5 h-2.5" aria-hidden="true" />
              BUTE
            </span>
          ) : phase === 'OPENING' && player.hasOpened ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#15382a] text-[#c6dfd0] border border-[#529274] text-[9px] font-bold">
              <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
              <span className="hidden sm:inline compact-land:hidden">Buka</span>
            </span>
          ) : null}

          {!player.isBot && voiceMode !== 'OFF' ? (
            <span
              title={isSpeaking ? 'Sedang berbicara' : voiceMode === 'PTT' ? 'Push-to-Talk' : 'Mic aktif'}
              className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-bold border ${
                isSpeaking
                  ? 'bg-[#c69032] text-[#1a110b] border-[#e7cf9e]'
                  : 'bg-[#112c21] text-[#b7d9c5] border-[#529274]'
              }`}
            >
              {voiceMode === 'PTT' && !isSpeaking ? (
                <Radio className="w-2.5 h-2.5" aria-hidden="true" />
              ) : (
                <Mic className="w-2.5 h-2.5" aria-hidden="true" />
              )}
            </span>
          ) : null}

          {aiControlled ? (
            <span
              data-testid={`seat-ai-${player.id}`}
              title={
                aiTakeoverReason === 'OFFLINE' || isOffline
                  ? 'Pemain terputus: Bot menjaga giliran hingga kembali'
                  : 'Pemain AFK: Bot menjaga giliran hingga diambil alih'
              }
              className="inline-flex items-center gap-0.5 rounded bg-[#2e2010] border border-[#c69032] px-1 py-0.5 text-[9px] font-bold text-[#f5d07a]"
            >
              <Cpu className="w-2.5 h-2.5" aria-hidden="true" />
              <span>{isOffline || aiTakeoverReason === 'OFFLINE' ? 'Bot·Off' : 'Bot·AFK'}</span>
            </span>
          ) : isOffline ? (
            <span
              data-testid={`seat-offline-${player.id}`}
              title="Sinyal pemain terputus: menunggu menyambung kembali"
              className="rounded bg-[#361715] border border-[#8e413b] px-1 py-0.5 text-[9px] font-bold text-[#f0b4ae]"
            >
              Reconn
            </span>
          ) : null}

          {trackTurnTimer && elapsedSec >= 10 ? (
            <span
              data-testid={`seat-timer-${player.id}`}
              title={
                isSlowThinking
                  ? 'Kelamaan mikir — waktunya lempar tomat atau Cepetan GC!'
                  : 'Waktu berpikir giliran'
              }
              className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-mono-num font-extrabold border ${
                isSlowThinking
                  ? 'border-[#f59e0b] bg-[#4a2809] text-[#fde68a] animate-pulse'
                  : 'border-[#785c3a] bg-[#21170e] text-[#e7cf9e]'
              }`}
            >
              <Clock className="w-2.5 h-2.5" aria-hidden="true" />
              {elapsedSec}d
            </span>
          ) : null}

          {!player.isBute ? (
            <span
              aria-label={`${player.name} memegang ${cardCount} kartu tertutup`}
              className="inline-flex items-center gap-1 rounded-md border border-[#529274] bg-[#081b14] px-1.5 py-0.5"
            >
              <span
                className="w-2 h-3 rounded-[2px] border border-[#cfc6b4]/70 card-back-pattern shrink-0"
                aria-hidden="true"
              />
              <strong
                className={`font-mono-num text-[11px] font-extrabold leading-none ${
                  cardCount <= 3 ? 'text-[#e0a42b]' : 'text-[#f2ece0]'
                }`}
              >
                {cardCount}
              </strong>
            </span>
          ) : null}
          </div>
        </div>
      </div>

      {trackTurnTimer && timerPct > 0 ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 bottom-0 h-[2.5px] rounded-full overflow-hidden bg-black/25"
        >
          <div
            className={`h-full transition-[width] duration-700 ${
              isSlowThinking ? 'bg-[#f59e0b]' : 'bg-[#c69032]/85'
            }`}
            style={{ width: `${timerPct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
});
