import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Radio, Smile, Volume2, VolumeX } from 'lucide-react';
import { TABLE_EMOTES, type EmoteId, type TableEmote } from '../network/emotes';
import type { MicMode } from '../network/protocol';

interface VoiceControlsProps {
  micMode: MicMode;
  pttPressed: boolean;
  isSpeaking: boolean;
  speakerEnabled: boolean;
  onChangeMicMode: (mode: MicMode) => void;
  onPttPress: (pressed: boolean) => void;
  onToggleSpeaker: () => void;
}

export function VoiceControlsBar({
  micMode,
  pttPressed,
  isSpeaking,
  speakerEnabled,
  onChangeMicMode,
  onPttPress,
  onToggleSpeaker,
}: VoiceControlsProps) {
  const cycleMicMode = () => {
    const next: MicMode =
      micMode === 'OFF' ? 'OPEN_MIC' : micMode === 'OPEN_MIC' ? 'PTT' : 'OFF';
    onChangeMicMode(next);
  };

  return (
    <div
      data-testid="voice-controls"
      className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#244c3c] bg-[#082017]/95 px-2 py-1 shadow-lg"
    >
      {/* Speaker Toggle */}
      <button
        type="button"
        onClick={onToggleSpeaker}
        data-testid="voice-speaker-btn"
        aria-pressed={speakerEnabled}
        title={speakerEnabled ? 'Matikan suara pemain lain' : 'Nyalakan suara pemain lain'}
        className={`inline-flex items-center gap-1 rounded-lg border px-2 min-h-[44px] md:min-h-[32px] compact-land:!min-h-[28px] text-[11px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
          speakerEnabled
            ? 'border-[#529274] bg-[#112c21] text-[#c6dfd0] hover:bg-[#173b2d]'
            : 'border-[#a84c42] bg-[#361715] text-[#f0b4ae] hover:bg-[#471f1c]'
        }`}
      >
        {speakerEnabled ? (
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline compact-land:hidden">
          {speakerEnabled ? 'Speaker' : 'Mute'}
        </span>
      </button>

      {/* Mic Mode Switch: OFF -> Open Mic -> Push-to-Talk */}
      <button
        type="button"
        onClick={cycleMicMode}
        data-testid="voice-mic-mode-btn"
        title="Ganti mode mikrofon: Mati / Open Mic / Push-to-Talk"
        className={`inline-flex items-center gap-1 rounded-lg border px-2 min-h-[44px] md:min-h-[32px] compact-land:!min-h-[28px] text-[11px] font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
          micMode === 'OPEN_MIC'
            ? isSpeaking
              ? 'border-[#c69032] bg-[#3a2a14] text-[#f2ece0]'
              : 'border-[#529274] bg-[#15382a] text-[#c6dfd0]'
            : micMode === 'PTT'
              ? 'border-[#785c3a] bg-[#291e12] text-[#e7cf9e]'
              : 'border-[#785c3a] bg-[#1a110c] text-[#c7bfb0] hover:text-[#f2ece0]'
        }`}
      >
        {micMode === 'OFF' ? (
          <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
        ) : micMode === 'PTT' ? (
          <Radio className="w-3.5 h-3.5 text-[#d4a03f]" aria-hidden="true" />
        ) : (
          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>
          {micMode === 'OFF' ? 'Mic Mati' : micMode === 'OPEN_MIC' ? 'Open Mic' : 'Mode PTT'}
        </span>
      </button>

      {/* Hold-to-Talk button (visible when micMode === 'PTT') */}
      {micMode === 'PTT' ? (
        <button
          type="button"
          data-testid="voice-ptt-hold-btn"
          aria-pressed={pttPressed}
          onPointerDown={(e) => {
            e.preventDefault();
            onPttPress(true);
          }}
          onPointerUp={() => onPttPress(false)}
          onPointerLeave={() => onPttPress(false)}
          onPointerCancel={() => onPttPress(false)}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              onPttPress(true);
            }
          }}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              onPttPress(false);
            }
          }}
          className={`touch-none select-none inline-flex items-center gap-1 rounded-lg border px-2.5 min-h-[44px] md:min-h-[32px] compact-land:!min-h-[28px] text-[11px] font-extrabold cursor-pointer transition-colors ${
            pttPressed
              ? 'border-[#e7cf9e] bg-[#c69032] text-[#1a110b]'
              : 'border-[#8a6526] bg-[#362614] text-[#f2ece0] hover:bg-[#45311a]'
          }`}
        >
          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{pttPressed ? 'Bicara…' : 'Tahan Bicara'}</span>
        </button>
      ) : null}
    </div>
  );
}

interface EmotePickerButtonProps {
  onSendEmote: (emoteId: EmoteId) => void;
}

export function EmotePickerButton({ onSendEmote }: EmotePickerButtonProps) {
  const [open, setOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ left: number; bottom: number }>({
    left: 8,
    bottom: 64,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const updatePosition = useCallback(() => {
    const btn = btnRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const popoverWidth = 256; // w-64
    const clampedLeft = Math.max(
      8,
      Math.min(window.innerWidth - popoverWidth - 8, rect.left)
    );
    const bottomOffset = Math.max(8, window.innerHeight - rect.top + 8);
    setPopoverCoords({ left: clampedLeft, bottom: bottomOffset });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onResize = () => updatePosition();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open, updatePosition]);

  return (
    <div className="relative shrink-0">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          if (!open) updatePosition();
          setOpen((v) => !v);
        }}
        data-testid="emote-picker-toggle-btn"
        aria-expanded={open}
        aria-label="Kirim emote ke meja"
        title="Emote Meja (+ Suara)"
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 min-h-[44px] md:min-h-[34px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 text-xs font-semibold cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
          open
            ? 'border-[#c69032] bg-[#332219] text-[#f2ece0]'
            : 'border-[#785c3a] bg-[#261912] text-[#ede5d4] hover:bg-[#332219]'
        }`}
      >
        <Smile className="w-3.5 h-3.5 text-[#d4a03f]" aria-hidden="true" />
        <span className="hidden sm:inline compact-land:hidden">Emote</span>
      </button>

      {open ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40"
          />
          <div
            data-testid="emote-picker-popover"
            style={{
              left: `${popoverCoords.left}px`,
              bottom: `${popoverCoords.bottom}px`,
            }}
            className="fixed z-50 w-64 rounded-xl border border-[#785c3a] bg-[#1a110c] p-2 shadow-2xl grid grid-cols-3 gap-1.5"
          >
            {TABLE_EMOTES.map((em) => (
              <button
                key={em.id}
                type="button"
                data-testid={`emote-send-${em.id}`}
                onClick={() => {
                  onSendEmote(em.id);
                  setOpen(false);
                }}
                className="min-h-[44px] flex flex-col items-center justify-center rounded-lg border border-[#785c3a] bg-[#120b07] px-1 py-1 text-center hover:border-[#c69032] hover:bg-[#241710] cursor-pointer touch-manipulation transition-colors"
              >
                <span className="text-base leading-none">{em.emoji}</span>
                <span className="text-[10px] font-semibold text-[#e7cf9e] mt-0.5 leading-tight">
                  {em.label}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function EmoteBubble({
  emote,
  testId,
}: {
  emote: TableEmote;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className="pointer-events-none z-40 inline-flex items-center gap-1.5 w-max max-w-[175px] sm:max-w-[240px] rounded-2xl border border-[#c69032] bg-[#1d120c] px-2.5 py-1 shadow-xl anim-emote-pop"
    >
      <span className="text-base leading-none shrink-0">{emote.emoji}</span>
      <span className="text-[11px] leading-tight font-extrabold text-[#f2ece0] whitespace-normal text-left">
        {emote.label}
      </span>
    </div>
  );
}
