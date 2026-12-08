import { RefreshCw, Sparkles, X } from 'lucide-react';

interface UpdateBannerProps {
  visible: boolean;
  latestVersion: string;
  applying: boolean;
  onApplyUpdate: () => void;
  onDismiss: () => void;
}

export function UpdateBanner({
  visible,
  latestVersion,
  applying,
  onApplyUpdate,
  onDismiss,
}: UpdateBannerProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-update-banner"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[92vw] max-w-md rounded-2xl border-2 border-[#c69032] bg-[#0e2d21]/95 px-4 py-3 text-[#f5efe6] shadow-[0_18px_45px_rgba(0,0,0,0.65)] backdrop-blur-md flex items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-[#c69032]/20 border border-[#c69032]/60 flex items-center justify-center shrink-0 mt-0.5">
          <Sparkles className="w-4 h-4 text-[#e7cf9e]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-extrabold text-[#f2ece0] leading-tight">
            Update NGEBOK Tersedia (v{latestVersion})
          </p>
          <p className="text-[11px] text-[#b7d9c5] mt-0.5 leading-snug">
            Tap Update untuk versi terbaru. Akun &amp; statistik aman.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onApplyUpdate}
          disabled={applying}
          data-testid="pwa-update-apply-btn"
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#e0a42b] px-3 py-1.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${applying ? 'animate-spin' : ''}`} aria-hidden="true" />
          {applying ? 'Memuat...' : 'Update'}
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tunda notifikasi update"
          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-[#2a624b] bg-[#082017] text-[#b7d9c5] hover:bg-[#133b2c] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
