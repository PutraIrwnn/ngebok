import { memo } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { getSuitGlyph } from '../engine/sort';
import type { TableMeld } from '../engine/types';
import { runValueToLabel } from '../engine/validator';
import { PlayingCard } from './PlayingCard';

interface TableMeldGroupProps {
  meld: TableMeld;
  ownerName: string;
  humanPlayerId: string;
  /** True when human can click any meld on the table to attempt a lay-off (no hints/spoilers!) */
  canAttemptLayOff: boolean;
  compact?: boolean;
  isRecentlyUpdated?: boolean;
  newlyAddedCardIds?: Set<string>;
  onLayOffClick: (meldId: string) => void;
}

export const TableMeldGroup = memo(function TableMeldGroup({
  meld,
  ownerName,
  humanPlayerId,
  canAttemptLayOff,
  compact = false,
  isRecentlyUpdated = false,
  newlyAddedCardIds,
  onLayOffClick,
}: TableMeldGroupProps) {
  const isSelfLockedForHuman =
    meld.type === 'RUN' &&
    meld.ownerId === humanPlayerId &&
    !meld.isTouchedByOther;

  const headerTitle =
    meld.type === 'RUN' && meld.suit && meld.runSlots && meld.runSlots.length > 0
      ? `${runValueToLabel(meld.runSlots[0]!.value)}–${runValueToLabel(
          meld.runSlots[meld.runSlots.length - 1]!.value
        )}${getSuitGlyph(meld.suit)}`
      : `Kembar ${meld.setRank ?? ''} (${meld.cards.length})`;

  const cardItems =
    meld.type === 'RUN' && meld.runSlots
      ? meld.runSlots.map((slot) => ({
          card: slot.card,
          representedSlotValue: slot.card.isWildcard ? slot.value : undefined,
        }))
      : meld.cards.map((card) => ({
          card,
          representedSlotValue: undefined,
        }));

  const cardSize = compact ? '2xs' : 'xs';
  const overlapMargin = compact
    ? cardItems.length > 6
      ? '-ml-3.5'
      : '-ml-2.5'
    : cardItems.length > 7
      ? '-ml-4'
      : '-ml-3';

  const body = (
    <div className="flex flex-col gap-1">
      {/* Minimal floating meld header directly above emerald felt */}
      <div className="flex items-center justify-between gap-1.5 px-0.5 text-[10px] leading-none">
        <div className="flex items-center gap-1 min-w-0">
          <span className="font-mono-num font-bold text-[#f7f2e7] truncate">
            {headerTitle}
          </span>
          <span className="text-[#b7d9c5] truncate">· {ownerName.replace(/^Bot\s+/i, '')}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isSelfLockedForHuman ? (
            <span
              title="Self-Lock: Seri milikmu sendiri belum disentuh pemain lain"
              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#261a10] text-[#f2c35b] border border-[#785c3a] text-[9px] font-semibold"
            >
              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
              Kunci
            </span>
          ) : null}

          {meld.isLockedHigh ? (
            <span
              title="Ujung As Atas sudah terkunci/mati"
              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#361715] text-[#f0b4ae] border border-[#8e413b] text-[9px] font-semibold"
            >
              <ShieldCheck className="w-2.5 h-2.5" aria-hidden="true" />
              As Mati
            </span>
          ) : null}
        </div>
      </div>

      {/* Cards strip */}
      <div className="flex items-center pl-0.5">
        {cardItems.map((item, idx) => {
          const isNewCard = newlyAddedCardIds?.has(item.card.id) ?? false;
          return (
            <div
              key={item.card.id}
              className={`${idx === 0 ? '' : overlapMargin} ${
                isNewCard ? 'anim-card-place' : ''
              }`}
            >
              <PlayingCard
                card={item.card}
                size={cardSize}
                representedSlotValue={item.representedSlotValue}
              />
            </div>
          );
        })}
      </div>
    </div>
  );

  if (canAttemptLayOff) {
    return (
      <button
        type="button"
        data-testid={`meld-${meld.id}`}
        onClick={() => onLayOffClick(meld.id)}
        aria-label={`Tempel kartu terpilih ke ${headerTitle}`}
        className={`min-h-[44px] text-left rounded-xl px-1.5 py-1 compact-land:px-1 compact-land:py-0.5 cursor-pointer card-spring hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] anim-meld-drop ${
          isRecentlyUpdated
            ? 'bg-[#133b2d]/85 ring-1 ring-[#e0a42b]'
            : 'bg-[#0a2b20]/45 ring-1 ring-[#529274]/80 hover:bg-[#134231]/80 hover:ring-[#e0a42b]'
        }`}
      >
        {body}
      </button>
    );
  }

  return (
    <div
      data-testid={`meld-${meld.id}`}
      className={`rounded-xl px-1 py-0.5 transition-colors duration-200 anim-meld-drop ${
        isRecentlyUpdated ? 'bg-[#133b2d]/80 ring-1 ring-[#c69032]' : ''
      }`}
    >
      {body}
    </div>
  );
});
