import { useEffect, useState } from 'react';
import type { Card } from '../engine/types';
import { PlayingCard } from './PlayingCard';

interface DealOverlayProps {
  dealerName: string;
  pohCard: Card;
  roundNumber: number;
  isRedeal: boolean;
  onComplete: () => void;
}

type DealStage = 'SHUFFLE' | 'DEAL' | 'POH_REVEAL';

const DEAL_FLYERS = [
  { id: 'f1', cls: 'anim-deal-bottom', delay: 0, dx: '-40px', rot: '-8deg' },
  { id: 'f2', cls: 'anim-deal-left', delay: 70, dy: '-14px', rot: '-14deg' },
  { id: 'f3', cls: 'anim-deal-top', delay: 140, dx: '-28px', rot: '-4deg' },
  { id: 'f4', cls: 'anim-deal-right', delay: 210, dy: '-12px', rot: '14deg' },
  { id: 'f5', cls: 'anim-deal-bottom', delay: 280, dx: '0px', rot: '2deg' },
  { id: 'f6', cls: 'anim-deal-left', delay: 350, dy: '12px', rot: '-10deg' },
  { id: 'f7', cls: 'anim-deal-top', delay: 420, dx: '28px', rot: '6deg' },
  { id: 'f8', cls: 'anim-deal-right', delay: 490, dy: '16px', rot: '18deg' },
  { id: 'f9', cls: 'anim-deal-bottom', delay: 560, dx: '42px', rot: '9deg' },
  { id: 'f10', cls: 'anim-deal-left', delay: 620, dy: '0px', rot: '-16deg' },
  { id: 'f11', cls: 'anim-deal-top', delay: 680, dx: '0px', rot: '-2deg' },
  { id: 'f12', cls: 'anim-deal-right', delay: 740, dy: '-4px', rot: '12deg' },
] as const;

export function DealOverlay({
  dealerName,
  pohCard,
  roundNumber,
  isRedeal,
  onComplete,
}: DealOverlayProps) {
  const [stage, setStage] = useState<DealStage>('SHUFFLE');

  useEffect(() => {
    // Respect prefers-reduced-motion for accessibility
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      onComplete();
      return;
    }

    const tDeal = window.setTimeout(() => setStage('DEAL'), 820);
    const tPoh = window.setTimeout(() => setStage('POH_REVEAL'), 1660);
    const tDone = window.setTimeout(() => onComplete(), 2250);

    return () => {
      window.clearTimeout(tDeal);
      window.clearTimeout(tPoh);
      window.clearTimeout(tDone);
    };
  }, [onComplete]);

  return (
    <div
      data-testid="deal-overlay"
      className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#071e16]/80 pointer-events-auto"
    >
      {/* Center Felt Animation Stage */}
      <div className="relative flex flex-col items-center justify-center min-h-[210px] compact-land:!min-h-0 w-80 compact-land:w-auto">
        {stage === 'SHUFFLE' ? (
          <div className="relative flex items-center justify-center h-28 w-44 compact-land:h-20 compact-land:scale-[0.82]">
            {/* Left Split Stack */}
            <div className="absolute flex items-center justify-center anim-shuffle-left">
              <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/70 card-back-pattern shadow-xl -translate-x-1 -translate-y-0.5" />
              <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/80 card-back-pattern shadow-xl absolute translate-x-0.5 translate-y-0.5" />
            </div>
            {/* Right Split Stack */}
            <div className="absolute flex items-center justify-center anim-shuffle-right">
              <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/70 card-back-pattern shadow-xl translate-x-1 -translate-y-0.5" />
              <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/80 card-back-pattern shadow-xl absolute -translate-x-0.5 translate-y-0.5" />
            </div>
            {/* Interleaving Riffle Cards */}
            {[0, 120, 240, 420, 540, 660].map((d) => (
              <div
                key={d}
                style={{ animationDelay: `${d}ms` }}
                className="w-14 h-20 rounded-md border border-[#f4e9d2]/80 card-back-pattern shadow-lg absolute anim-shuffle-riffle"
              />
            ))}
          </div>
        ) : null}

        {stage === 'DEAL' ? (
          <div className="relative flex items-center justify-center h-28 w-44 compact-land:h-20 compact-land:scale-[0.82]">
            {/* Base Stock Stack */}
            <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/80 card-back-pattern shadow-2xl translate-y-1" />
            <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/90 card-back-pattern shadow-2xl absolute" />

            {/* Flying Cards Toward All 4 Seats */}
            {DEAL_FLYERS.map((flyer) => (
              <div
                key={flyer.id}
                style={
                  {
                    animationDelay: `${flyer.delay}ms`,
                    '--dx': 'dx' in flyer ? flyer.dx : '0px',
                    '--dy': 'dy' in flyer ? flyer.dy : '0px',
                    '--rot': flyer.rot,
                  } as React.CSSProperties
                }
                className={`w-12 h-18 rounded-md border border-[#f4e9d2]/90 card-back-pattern shadow-lg absolute ${flyer.cls}`}
              />
            ))}
          </div>
        ) : null}

        {stage === 'POH_REVEAL' ? (
          <div className="relative flex items-center justify-center h-28 w-52 gap-3 compact-land:h-20 compact-land:scale-[0.82]">
            {/* Remaining 24 Closed Stock */}
            <div className="relative">
              <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/80 card-back-pattern shadow-xl translate-y-1 translate-x-1" />
              <div className="w-16 h-24 rounded-lg border-2 border-[#f4e9d2]/90 card-back-pattern shadow-xl absolute inset-0 flex items-end justify-center pb-1.5">
                <span className="text-[10px] font-mono-num font-bold text-amber-200/90 bg-black/50 px-1.5 rounded">
                  24
                </span>
              </div>
            </div>

            {/* Revealed Poh Indicator Card */}
            <div className="anim-poh-reveal shadow-2xl">
              <PlayingCard card={pohCard} size="md" />
            </div>
          </div>
        ) : null}

        {/* Status Label */}
        <div className="mt-5 compact-land:mt-1 rounded-lg border border-[#442d1f] bg-[#1b120d] px-4 py-1.5 compact-land:px-3 compact-land:py-1 text-xs compact-land:text-[11px] font-semibold text-[#f2ece0] shadow-md">
          <span>
            {stage === 'SHUFFLE'
              ? isRedeal
                ? `Semua Bute! ${dealerName} mengocok ulang dek…`
                : `Ronde ${roundNumber} • ${dealerName} mengocok 108 kartu…`
              : stage === 'DEAL'
                ? 'Membagikan 21 kartu ke 4 pemain…'
                : `Poh Ronde ${roundNumber}: Angka ${pohCard.rank} = Wildcard`}
          </span>
        </div>

        <button
          type="button"
          onClick={onComplete}
          data-testid="skip-deal-btn"
          className="mt-3 compact-land:mt-1 text-[11px] font-semibold text-emerald-200/80 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
        >
          Lewati Animasi
        </button>
      </div>
    </div>
  );
}
