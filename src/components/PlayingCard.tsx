import { memo } from 'react';
import { getSuitGlyph, isRedSuit } from '../engine/sort';
import type { Card } from '../engine/types';
import { runValueToLabel } from '../engine/validator';
import { CardArtwork } from './CardArtwork';

interface PlayingCardProps {
  card: Card;
  selected?: boolean;
  dimmed?: boolean;
  size?: '2xs' | 'xs' | 'sm' | 'md';
  /** When displayed inside a table Run, shows which rank slot a wildcard is representing */
  representedSlotValue?: number;
  onClick?: () => void;
  interactive?: boolean;
  style?: React.CSSProperties;
}

const SIZE_CLASSES = {
  '2xs': 'w-7 h-11 sm:w-8 sm:h-12 compact-land:!w-6 compact-land:!h-9 rounded text-[10px]',
  xs: 'w-9 h-[52px] sm:w-10 sm:h-[58px] compact-land:!w-7 compact-land:!h-11 rounded-md text-[11px]',
  sm: 'w-12 h-[68px] sm:w-14 sm:h-20 compact-land:!w-10 compact-land:!h-14 rounded-lg text-xs sm:text-sm',
  md: 'w-[46px] h-[68px] sm:w-[58px] sm:h-[86px] lg:w-[70px] lg:h-[102px] compact-land:!w-[43px] compact-land:!h-[60px] rounded-md md:rounded-lg text-[13px] sm:text-sm md:text-base compact-land:text-[12px]',
} as const;

export const PlayingCard = memo(function PlayingCard({
  card,
  selected = false,
  dimmed = false,
  size = 'md',
  representedSlotValue,
  onClick,
  interactive = false,
  style,
}: PlayingCardProps) {
  const isJoker = card.rank === 'JOKER';
  const isFaceOrAce =
    card.rank === 'J' || card.rank === 'Q' || card.rank === 'K' || card.rank === 'A';
  const isPoh = card.isWildcard && !isJoker;
  const red = isRedSuit(card.suit);
  const glyph = getSuitGlyph(card.suit);

  const inkColor = isJoker
    ? 'text-amber-700'
    : red
      ? 'text-[#c82333]'
      : 'text-[#161b22]';

  const borderClass = selected
    ? 'border-[#b87f24] border-2'
    : card.isWildcard
      ? 'border-[#c69032] border-2'
      : 'border-[#ccc2af] border';

  const label = isJoker
    ? 'Joker (Wildcard)'
    : `${card.rank} ${card.suit}${isPoh ? ' (Poh Wildcard)' : ''}`;

  const isCompact = size === '2xs' || size === 'xs';

  const content = (
    <>
      {/* Top-left corner index: enlarged for 21-card mobile fan overlap legibility */}
      {isJoker ? (
        <div
          className={`pointer-events-none absolute top-0.5 left-0.5 flex flex-col items-center leading-[0.84] font-extrabold text-[#c82333] ${
            size === '2xs'
              ? 'text-[5px]'
              : size === 'xs'
                ? 'text-[6px]'
                : size === 'sm'
                  ? 'text-[7px]'
                  : 'text-[8px]'
          }`}
        >
          <span>★</span>
          <span>J</span>
          <span>O</span>
          <span>K</span>
          <span>E</span>
          <span>R</span>
        </div>
      ) : (
        <div
          className={`flex flex-col items-center leading-[0.95] font-extrabold ${inkColor} ${
            isCompact ? 'pt-0.5 pl-0.5' : 'pt-1 pl-1 sm:pl-1.5'
          } self-start`}
        >
          <span className="font-mono-num tracking-tight">{card.rank}</span>
          <span
            className={
              size === '2xs'
                ? 'text-[8px]'
                : size === 'xs'
                  ? 'text-[9px]'
                  : 'text-[11px] sm:text-xs'
            }
          >
            {glyph}
          </span>
          {isPoh && size === 'md' ? (
            <span className="mt-0.5 rounded-sm bg-[#d99b26] px-0.5 text-[6px] font-extrabold leading-tight text-[#1a110b] sm:hidden">
              POH
            </span>
          ) : null}
        </div>
      )}

      {/* Center artwork: Bicycle-style Joker & J/Q/K/A portraits */}
      <div
        className={`flex-1 flex flex-col items-center justify-center ${inkColor} overflow-hidden ${
          isJoker ? 'pl-1.5 pt-0.5' : ''
        }`}
      >
        {isJoker || isFaceOrAce ? (
          <CardArtwork rank={card.rank} suit={card.suit} size={size} />
        ) : (
          <span
            className={
              size === '2xs'
                ? 'text-xs leading-none'
                : size === 'xs'
                  ? 'text-sm leading-none'
                  : size === 'sm'
                    ? 'text-xl leading-none'
                    : 'text-2xl leading-none'
            }
            aria-hidden="true"
          >
            {glyph}
          </span>
        )}
      </div>

      {/* Poh / Joker Wildcard footer pill or represented slot value on table */}
      {representedSlotValue !== undefined && card.isWildcard ? (
        <div
          className={`w-full bg-amber-600 text-[#fffdf8] font-mono-num font-bold py-0.5 leading-none rounded-b-[4px] ${
            isCompact ? 'text-[8px] text-left pl-0.5' : 'text-[9px] text-center'
          }`}
        >
          ={runValueToLabel(representedSlotValue)}
        </div>
      ) : isPoh ? (
        <div
          className={`w-full bg-[#d99b26] text-[#1d120c] font-bold text-center leading-none rounded-b-[4px] ${
            isCompact ? 'text-[7px] py-0.5' : 'text-[9px] py-0.5'
          }`}
        >
          POH
        </div>
      ) : isJoker ? (
        <div
          className={`w-full bg-[#2c1b12] text-[#f5d07a] font-bold text-center leading-none rounded-b-[4px] ${
            isCompact ? 'text-[7px] py-0.5' : 'text-[9px] py-0.5'
          }`}
        >
          WILD
        </div>
      ) : (
        <div
          className={`self-end pb-1 pr-1.5 leading-none font-mono-num font-bold opacity-55 ${inkColor} ${
            isCompact ? 'hidden' : 'text-[10px]'
          }`}
          aria-hidden="true"
        >
          {card.rank}
        </div>
      )}
    </>
  );

  const baseClass = [
    'relative flex flex-col select-none shrink-0 card-surface card-spring',
    SIZE_CLASSES[size],
    borderClass,
    selected ? 'card-surface-selected -translate-y-2.5 md:-translate-y-4 compact-land:!-translate-y-2 z-30' : '',
    dimmed ? 'opacity-75 saturate-75' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={selected}
        style={style}
        className={`${baseClass} cursor-pointer touch-manipulation [@media(hover:hover)]:hover:-translate-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2c35b] focus-visible:z-40`}
      >
        {content}
      </button>
    );
  }

  return (
    <div style={style} aria-label={label} className={baseClass}>
      {content}
    </div>
  );
});
