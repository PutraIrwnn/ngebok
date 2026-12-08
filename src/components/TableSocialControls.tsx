import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Mic, MicOff, Radio, Send, Smile, Volume2, VolumeX } from 'lucide-react';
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

export function QuickChatButton({
  onSendChat,
}: {
  onSendChat: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [coords, setCoords] = useState<{ left: number; bottom: number }>({
    left: 8,
    bottom: 64,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const updatePos = useCallback(() => {
    const btn = btnRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 16);
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
    const bottomOffset = Math.max(8, window.innerHeight - rect.top + 8);
    setCoords({ left: clampedLeft, bottom: bottomOffset });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    window.addEventListener('resize', updatePos);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', updatePos);
    };
  }, [open, updatePos]);

  const submitChat = () => {
    const clean = draft.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!clean) return;
    onSendChat(clean);
    setDraft('');
    setOpen(false);
  };

  return (
    <div className="relative shrink-0">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          if (!open) updatePos();
          setOpen((v) => !v);
        }}
        data-testid="quick-chat-toggle-btn"
        aria-expanded={open}
        aria-label="Ketik chat bubble ke meja"
        title="Ketik Chat Bebas"
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 min-h-[44px] md:min-h-[34px] md:py-1.5 compact-land:!min-h-[30px] compact-land:!h-[30px] compact-land:!px-2 compact-land:!py-0 text-xs font-semibold cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
          open
            ? 'border-[#529274] bg-[#16362a] text-[#f2ece0]'
            : 'border-[#785c3a] bg-[#261912] text-[#ede5d4] hover:bg-[#332219]'
        }`}
      >
        <MessageCircle className="w-3.5 h-3.5 text-[#b7d9c5]" aria-hidden="true" />
        <span className="hidden sm:inline compact-land:hidden">Chat</span>
      </button>

      {open ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40"
          />
          <form
            data-testid="quick-chat-popover"
            onSubmit={(e) => {
              e.preventDefault();
              submitChat();
            }}
            style={{
              left: `${coords.left}px`,
              bottom: `${coords.bottom}px`,
            }}
            className="fixed z-50 w-72 max-w-[calc(100vw-16px)] rounded-xl border border-[#785c3a] bg-[#1a110c] p-2 shadow-2xl flex items-center gap-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={80}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ketik chat ke meja..."
              data-testid="quick-chat-input"
              aria-label="Pesan chat ke meja"
              className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[#4a3021] bg-[#120b07] px-2.5 text-xs text-[#f2ece0] placeholder:text-[#8b8273] focus:border-[#c69032] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              data-testid="quick-chat-send-btn"
              aria-label="Kirim chat"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-[#c69032] px-2.5 text-xs font-extrabold text-[#1a110b] hover:bg-[#e0a42b] disabled:opacity-45 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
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

/**
 * Rendered inside a relative rounded container when a thrown tomato lands on that player.
 */
export function TomatoSplatOverlay({ testId }: { testId?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-[inherit] anim-tomato-splat"
    >
      {/* Subtle red pulp tint */}
      <div className="absolute inset-0 bg-[#9b1c15]/25" />

      {/* Center-left splat blob with radial droplets & dripping sauce */}
      <svg
        viewBox="0 0 120 72"
        preserveAspectRatio="none"
        className="w-full h-full drop-shadow-[0_2px_4px_rgba(90,10,6,0.65)]"
      >
        {/* Main smashed tomato pulp */}
        <path
          d="M27,26 C21,15 31,7 39,14 C46,7 58,12 55,22 C65,24 66,35 56,38 C59,48 48,54 41,47 C35,55 24,49 27,39 C17,37 17,27 27,26 Z"
          fill="#d93226"
          fillOpacity="0.88"
        />
        {/* Secondary splash & edge drops */}
        <path
          d="M78,19 C75,13 84,9 88,15 C95,12 100,20 93,24 C97,30 89,35 84,30 C77,32 74,24 78,19 Z"
          fill="#c42419"
          fillOpacity="0.78"
        />
        {/* Vertical tomato juice drips */}
        <rect x="33" y="42" width="4.2" height="24" rx="2.1" fill="#c42419" fillOpacity="0.88" />
        <rect x="44" y="43" width="3.2" height="17" rx="1.6" fill="#d93226" fillOpacity="0.82" />
        <rect x="84" y="27" width="3" height="22" rx="1.5" fill="#b71c1c" fillOpacity="0.78" />
        {/* Tiny stray splatter dots */}
        <circle cx="14" cy="18" r="3" fill="#d93226" fillOpacity="0.8" />
        <circle cx="67" cy="48" r="2.5" fill="#e03c30" fillOpacity="0.78" />
        <circle cx="105" cy="39" r="3.2" fill="#c42419" fillOpacity="0.75" />
        <circle cx="20" cy="54" r="2.2" fill="#b71c1c" fillOpacity="0.72" />
        {/* Gloss highlight + tomato seeds */}
        <ellipse cx="35" cy="23" rx="5.5" ry="2.3" transform="rotate(-18 35 23)" fill="#ff8a7a" fillOpacity="0.45" />
        <ellipse cx="38" cy="31" rx="1.7" ry="1" transform="rotate(24 38 31)" fill="#f8d477" />
        <ellipse cx="47" cy="27" rx="1.6" ry="0.9" transform="rotate(-30 47 27)" fill="#f8d477" />
        <ellipse cx="31" cy="36" rx="1.5" ry="0.9" transform="rotate(15 31 36)" fill="#f8d477" />
        <ellipse cx="86" cy="22" rx="1.4" ry="0.85" transform="rotate(-18 86 22)" fill="#f8d477" />
      </svg>
    </div>
  );
}
