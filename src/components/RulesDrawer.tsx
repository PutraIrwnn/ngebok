import { BookOpen, Download, Home, LogOut, Music, RotateCcw, RotateCw, Settings2, Volume2, VolumeX, X } from 'lucide-react';
import type { AudioSettings } from '../audio/soundEngine';

interface RulesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  targetScore: 100 | 150 | 200;
  onChangeTargetScore: (val: 100 | 150 | 200) => void;
  wildcardPointValue: number;
  onChangeWildcardPoints: (val: number) => void;
  botSpeedMs: number;
  onChangeBotSpeed: (ms: number) => void;
  audioSettings: AudioSettings;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  onTestSfx: () => void;
  onRestartMatch: () => void;
  isGameActive?: boolean;
  isOnlineMode?: boolean;
  onGoHome?: () => void;
  onAbandonMatch?: () => void;
  isLandscapeViewport?: boolean;
  onToggleOrientation?: () => void;
  canInstallApp?: boolean;
  onInstallApp?: () => void;
}

export function RulesDrawer({
  isOpen,
  onClose,
  targetScore,
  onChangeTargetScore,
  wildcardPointValue,
  onChangeWildcardPoints,
  botSpeedMs,
  onChangeBotSpeed,
  audioSettings,
  onUpdateAudio,
  onTestSfx,
  onRestartMatch,
  isGameActive = false,
  isOnlineMode = false,
  onGoHome,
  onAbandonMatch,
  isLandscapeViewport = false,
  onToggleOrientation,
  canInstallApp = false,
  onInstallApp,
}: RulesDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-drawer-title"
      className="fixed inset-0 z-50 flex items-end sm:items-stretch justify-center sm:justify-end bg-black/70 overscroll-contain"
    >
      <div className="w-full sm:max-w-md max-h-[88dvh] sm:max-h-full sm:h-full rounded-t-2xl sm:rounded-none bg-[#1b110c] border-t sm:border-t-0 sm:border-l border-[#785c3a] text-[#f5efe6] flex flex-col shadow-2xl anim-sheet-up safe-pb overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#3a261a] flex items-center justify-between shrink-0">
          <h2
            id="rules-drawer-title"
            className="font-display text-base sm:text-lg font-bold flex items-center gap-2"
          >
            <BookOpen className="w-5 h-5 text-[#e0a42b]" aria-hidden="true" />
            Menu, Audio &amp; Aturan
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel aturan"
            className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-2 rounded-lg text-stone-300 hover:bg-white/10 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5 text-sm leading-relaxed">
          {/* Quick Mobile & Table Actions */}
          {(isGameActive || onToggleOrientation || canInstallApp) ? (
            <section className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateAudio({ bgmEnabled: !audioSettings.bgmEnabled })}
                aria-pressed={audioSettings.bgmEnabled}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] ${
                  audioSettings.bgmEnabled
                    ? 'border-[#785c3a] bg-[#291e12] text-[#e7cf9e]'
                    : 'border-[#523d27] bg-[#140d09] text-[#c7bfb0]'
                }`}
              >
                <Music className="w-4 h-4" aria-hidden="true" />
                {audioSettings.bgmEnabled ? 'Musik ON' : 'Musik OFF'}
              </button>

              <button
                type="button"
                onClick={() => onUpdateAudio({ sfxEnabled: !audioSettings.sfxEnabled })}
                aria-pressed={audioSettings.sfxEnabled}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b] ${
                  audioSettings.sfxEnabled
                    ? 'border-[#529274] bg-[#112c21] text-[#c6dfd0]'
                    : 'border-[#523d27] bg-[#140d09] text-[#c7bfb0]'
                }`}
              >
                {audioSettings.sfxEnabled ? (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                )}
                {audioSettings.sfxEnabled ? 'SFX ON' : 'SFX OFF'}
              </button>

              {onToggleOrientation ? (
                <button
                  type="button"
                  onClick={() => {
                    onToggleOrientation();
                    onClose();
                  }}
                  className="lg:hidden min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#785c3a] bg-[#261912] px-3 text-xs font-bold text-[#e7cf9e] cursor-pointer"
                >
                  <RotateCw className="w-4 h-4 text-[#e0a42b]" aria-hidden="true" />
                  {isLandscapeViewport ? 'Mode Portrait' : 'Mode Landscape'}
                </button>
              ) : null}

              {canInstallApp && onInstallApp ? (
                <button
                  type="button"
                  onClick={() => {
                    onInstallApp();
                    onClose();
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#c69032] px-3 text-xs font-extrabold text-[#1a110b] cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Install App
                </button>
              ) : null}

              {isGameActive && onGoHome ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoHome();
                  }}
                  className={`${
                    !isOnlineMode && onAbandonMatch ? 'col-span-1' : 'col-span-2'
                  } min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#785c3a] bg-[#261912] px-3 text-xs font-bold text-[#f2ece0] hover:bg-[#332219] cursor-pointer`}
                >
                  <Home className="w-4 h-4 text-[#e0a42b] shrink-0" aria-hidden="true" />
                  <span>{isOnlineMode ? 'Keluar Room' : 'Ke Beranda'}</span>
                </button>
              ) : null}

              {isGameActive && !isOnlineMode && onAbandonMatch ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAbandonMatch();
                  }}
                  className="col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#8e413b] bg-[#361715] px-3 text-xs font-bold text-[#f0b4ae] hover:bg-[#491f1c] cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Akhiri Match</span>
                </button>
              ) : null}
            </section>
          ) : null}

          {/* Match Settings */}
          <section className="rounded-xl bg-[#24160f] border border-[#785c3a] p-4 space-y-4">
            <h3 className="font-display font-bold text-amber-300 flex items-center gap-1.5 text-sm">
              <Settings2 className="w-4 h-4" aria-hidden="true" />
              Pengaturan Meja
            </h3>

            <div>
              <span className="block text-xs text-stone-300 mb-2">
                Batas Poin Jadi Ketua RT (berlaku saat Match Baru)
              </span>
              <div className="grid grid-cols-3 gap-2">
                {([100, 150, 200] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeTargetScore(val)}
                    className={`min-h-[44px] md:min-h-0 py-2 rounded-lg font-mono-num text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      targetScore === val
                        ? 'bg-[#e0a42b] text-[#1d120c] border-[#e0a42b]'
                        : 'bg-[#160e0a] text-stone-200 border-[#3f291c] hover:border-amber-600/60'
                    }`}
                  >
                    {val} Poin
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="drawer-wildcard-points-input"
                className="block text-xs text-stone-300 mb-2"
              >
                Nilai Penalti Poh &amp; Joker (berlaku saat Match Baru)
              </label>
              <div className="grid grid-cols-5 gap-2">
                {([5, 10, 15, 20] as const).map((pts) => (
                  <button
                    key={pts}
                    type="button"
                    onClick={() => onChangeWildcardPoints(pts)}
                    className={`min-h-[44px] md:min-h-0 py-2 rounded-lg font-mono-num text-xs font-bold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      wildcardPointValue === pts
                        ? 'bg-[#e0a42b] text-[#1d120c] border-[#e0a42b]'
                        : 'bg-[#160e0a] text-stone-200 border-[#3f291c] hover:border-amber-600/60'
                    }`}
                  >
                    {pts}
                  </button>
                ))}
                <input
                  id="drawer-wildcard-points-input"
                  type="number"
                  min={1}
                  max={100}
                  value={wildcardPointValue}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed)) {
                      onChangeWildcardPoints(parsed);
                    }
                  }}
                  aria-label="Custom nilai penalti Poh dan Joker"
                  className={`min-h-[44px] md:min-h-0 py-2 w-full rounded-lg font-mono-num text-xs font-bold text-center border bg-[#160e0a] text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                    ![5, 10, 15, 20].includes(wildcardPointValue)
                      ? 'border-[#e0a42b] text-amber-300'
                      : 'border-[#3f291c]'
                  }`}
                />
              </div>
            </div>

            <div>
              <span className="block text-xs text-stone-300 mb-2">Kecepatan Giliran Bot</span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Cepat', ms: 380 },
                  { label: 'Normal', ms: 900 },
                  { label: 'Santai', ms: 1450 },
                ].map((opt) => (
                  <button
                    key={opt.ms}
                    type="button"
                    onClick={() => onChangeBotSpeed(opt.ms)}
                    className={`min-h-[44px] md:min-h-0 py-2 rounded-lg text-xs font-semibold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69032] ${
                      botSpeedMs === opt.ms
                        ? 'bg-[#1e5a42] text-[#f2ece0] border-[#34785b]'
                        : 'bg-[#160e0a] text-[#c7bfb0] border-[#3f291c] hover:border-[#2e5a47]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onRestartMatch();
                onClose();
              }}
              className="w-full min-h-[44px] md:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg border border-red-800/70 bg-red-950/60 px-4 py-2 text-xs font-bold text-red-200 hover:bg-red-900/70 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Mulai Ulang Match (Reset Skor ke 0)
            </button>
          </section>

          {/* Audio Settings */}
          <section className="rounded-xl bg-[#261810] border border-[#4a3021] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-amber-300 flex items-center gap-1.5 text-sm">
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                Audio & Lagu Meja
              </h3>
              <button
                type="button"
                onClick={onTestSfx}
                className="rounded-md border border-amber-700/60 bg-amber-950/60 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/70 cursor-pointer"
              >
                Tes Suara
              </button>
            </div>

            {/* BGM Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="bgm-vol-slider" className="flex items-center gap-1.5 text-stone-200 font-medium">
                  <Music className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  Lagu Latar (Lounge Pos Ronda)
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[11px] text-stone-400">
                    {Math.round(audioSettings.bgmVolume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateAudio({ bgmEnabled: !audioSettings.bgmEnabled })}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                      audioSettings.bgmEnabled
                        ? 'bg-emerald-700 text-white'
                        : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    {audioSettings.bgmEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <input
                id="bgm-vol-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings.bgmVolume * 100)}
                onChange={(e) =>
                  onUpdateAudio({
                    bgmVolume: Number(e.target.value) / 100,
                    bgmEnabled: Number(e.target.value) > 0,
                  })
                }
                className="w-full accent-[#e0a42b] cursor-pointer"
              />
            </div>

            {/* SFX Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sfx-vol-slider" className="flex items-center gap-1.5 text-stone-200 font-medium">
                  <Volume2 className="w-3.5 h-3.5 text-[#c2d8cb]" aria-hidden="true" />
                  Efek Suara Kartu & Aksi
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[11px] text-stone-400">
                    {Math.round(audioSettings.sfxVolume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateAudio({ sfxEnabled: !audioSettings.sfxEnabled })}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                      audioSettings.sfxEnabled
                        ? 'bg-emerald-700 text-white'
                        : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    {audioSettings.sfxEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <input
                id="sfx-vol-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings.sfxVolume * 100)}
                onChange={(e) =>
                  onUpdateAudio({
                    sfxVolume: Number(e.target.value) / 100,
                    sfxEnabled: Number(e.target.value) > 0,
                  })
                }
                className="w-full accent-[#e0a42b] cursor-pointer"
              />
            </div>
          </section>

          {/* Core Rules Quick Guide */}
          <section className="space-y-3 text-xs text-stone-200">
            <h3 className="font-display font-bold text-sm text-[#fbf8f1]">
              Ringkasan Aturan Ngebok
            </h3>

            <div className="space-y-1">
              <p className="font-bold text-amber-300">1. Setup & Kartu Poh (Wildcard)</p>
              <p className="text-stone-300">
                108 kartu (2 dek + 4 Joker). Tiap pemain pegang 21 kartu tanpa cangkul. 1 kartu non-Joker dari sisa 24 dibuka sebagai patokan <strong>Poh</strong>: semua angka sama (semua kembang) jadi Wildcard sejajar Joker (nilai penalti saat ini <strong>{wildcardPointValue} poin</strong> per kartu).
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-amber-300">2. Fase Pembukaan & Bute</p>
              <p className="text-stone-300">
                Semua pemain wajib buka minimal 1 <strong>Seri sekembang ≥ 4 kartu</strong> sebelum giliran normal dimulai. Gagal buka = <strong>Bute (+50 poin)</strong> dan gugur ronde ini. Semua 4 Bute = kocok ulang tanpa penalti.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-amber-300">3. Turun Baru & Tempel (1 Aksi/Giliran)</p>
              <ul className="list-disc pl-4 space-y-1 text-stone-300">
                <li><strong>Seri (≥3):</strong> Sekembang berurutan, As tidak boleh memutar (K-A-2 dilarang). Ujung As Atas terkunci/mati.</li>
                <li><strong>Self-Lock:</strong> Dilarang menempel ke Seri milik sendiri (termasuk Seri pembuka) sebelum disentuh pemain lain.</li>
                <li><strong>Kembar Wajib All-In:</strong> Turun atau menempel Kembar wajib mengeluarkan <em>seluruh</em> kartu asli angka tersebut yang ada di tangan sekaligus.</li>
                <li><strong>Wildcard:</strong> Kombinasi baru wajib minimal 1 kartu asli. Menempel ke meja dilarang Wildcard sendirian (wajib tandem kartu asli), dan menempel ke Seri menggunakan Poh/Joker wajib <strong>runtut menyambung di satu ujung</strong> (tidak boleh dipisah di ujung kiri &amp; kanan).</li>
              </ul>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-amber-300">4. Buang Kartu Mati, Skor &amp; Ketua RT</p>
              <p className="text-stone-300">
                Hanya aktif jika <strong>buntu total</strong>. Habis kartu lewat turun/tempel = <strong>Menang Murni (-50)</strong>. Habis karena buang kartu mati tidak mendapat bonus -50. Sisa tangan + kartu mati dihitung sesuai angka (J/Q/K/A = 10, Poh/Joker = {wildcardPointValue}). Pemain dengan <strong>poin ronde terkecil</strong> (termasuk Menang Murni) <strong>jalan duluan</strong> di ronde berikutnya. Pemain pertama yang menembus <strong>{targetScore} poin</strong> dilantik jadi <strong>Ketua RT</strong>, langsung mengocok ronde berikutnya, dan poin seluruh pemain di-reset kembali ke <strong>0</strong>!
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
