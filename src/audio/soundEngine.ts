/**
 * Procedural Web Audio Engine for NGEBOK
 * - Cozy "Pos Ronda / Acoustic Lounge" bossa-jazz BGM (warm Rhodes chords, walking bass, soft brush percussion, gentle melody)
 * - Tactile tabletop Card & Game SFX (card snap, riffle shuffle, felt slap, marimba chimes, Bute sigh, victory fanfare)
 * - Zero external audio assets required; 100% offline-ready and autoplay-policy compliant.
 */

import type { EmoteId } from '../network/emotes';

export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
}

const STORAGE_KEY = 'ngebok_audio_settings_v1';

const DEFAULT_SETTINGS: AudioSettings = {
  bgmEnabled: true,
  sfxEnabled: true,
  bgmVolume: 0.45,
  sfxVolume: 0.75,
};

// Warm cozy bossa-lounge chord progression (Hz frequencies: bass + Rhodes voicing)
interface LoungeBar {
  bass: number;
  bassFifth: number;
  chord: number[];
  melodyPool: number[];
}

const LOUNGE_PROGRESSION: LoungeBar[] = [
  // Cmaj9
  {
    bass: 130.81, // C3
    bassFifth: 196.0, // G3
    chord: [261.63, 329.63, 392.0, 493.88, 587.33], // C4 E4 G4 B4 D5
    melodyPool: [659.25, 783.99, 587.33, 523.25],
  },
  // Am9
  {
    bass: 110.0, // A2
    bassFifth: 164.81, // E3
    chord: [220.0, 261.63, 329.63, 392.0, 493.88], // A3 C4 E4 G4 B4
    melodyPool: [659.25, 587.33, 523.25, 493.88],
  },
  // Dm9
  {
    bass: 146.83, // D3
    bassFifth: 220.0, // A3
    chord: [293.66, 349.23, 440.0, 523.25, 659.25], // D4 F4 A4 C5 E5
    melodyPool: [659.25, 698.46, 587.33, 523.25],
  },
  // G13
  {
    bass: 98.0, // G2
    bassFifth: 146.83, // D3
    chord: [246.94, 329.63, 349.23, 440.0, 587.33], // B3 E4 F4 A4 D5
    melodyPool: [587.33, 659.25, 493.88, 523.25],
  },
  // Em7
  {
    bass: 164.81, // E3
    bassFifth: 123.47, // B2
    chord: [246.94, 293.66, 329.63, 392.0, 493.88], // B3 D4 E4 G4 B4
    melodyPool: [783.99, 659.25, 587.33, 493.88],
  },
  // A7(13)
  {
    bass: 110.0, // A2
    bassFifth: 164.81, // E3
    chord: [220.0, 277.18, 329.63, 392.0, 554.37], // A3 C#4 E4 G4 C#5
    melodyPool: [659.25, 554.37, 587.33, 440.0],
  },
  // Dm9
  {
    bass: 146.83, // D3
    bassFifth: 220.0, // A3
    chord: [293.66, 349.23, 440.0, 523.25, 659.25],
    melodyPool: [587.33, 659.25, 698.46, 880.0],
  },
  // G9sus4 -> resolve to Cmaj9
  {
    bass: 98.0, // G2
    bassFifth: 146.83, // D3
    chord: [261.63, 293.66, 349.23, 440.0, 493.88], // C4 D4 F4 A4 B4
    melodyPool: [587.33, 523.25, 493.88, 392.0],
  },
];

// Subtle bossa-nova comping step triggers (16 eighth-note grid per 2 bars, or 8 eighth-notes per bar)
// Steps 0..7 = eighth notes in a 4/4 bar
const CHORD_TRIGGERS = new Set([0, 3, 6]);
const SHAKER_ACCENTS = [0.55, 0.25, 0.45, 0.3, 0.6, 0.25, 0.45, 0.35];

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0.5;
  return Math.min(1, Math.max(0, val));
}

function loadSavedSettings(): AudioSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_SETTINGS };
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      bgmEnabled: typeof parsed.bgmEnabled === 'boolean' ? parsed.bgmEnabled : DEFAULT_SETTINGS.bgmEnabled,
      sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
      bgmVolume: typeof parsed.bgmVolume === 'number' ? clamp01(parsed.bgmVolume) : DEFAULT_SETTINGS.bgmVolume,
      sfxVolume: typeof parsed.sfxVolume === 'number' ? clamp01(parsed.sfxVolume) : DEFAULT_SETTINGS.sfxVolume,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings: AudioSettings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
}

export class NgebokSoundEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings;
  private unlocked = false;
  private bgmTimer: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0; // 8 eighth-notes per bar
  private currentBar = 0;

  constructor(initialSettings?: Partial<AudioSettings>) {
    this.settings = {
      ...loadSavedSettings(),
      ...initialSettings,
    };
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    const next: AudioSettings = {
      bgmEnabled: partial.bgmEnabled ?? this.settings.bgmEnabled,
      sfxEnabled: partial.sfxEnabled ?? this.settings.sfxEnabled,
      bgmVolume:
        partial.bgmVolume !== undefined ? clamp01(partial.bgmVolume) : this.settings.bgmVolume,
      sfxVolume:
        partial.sfxVolume !== undefined ? clamp01(partial.sfxVolume) : this.settings.sfxVolume,
    };

    this.settings = next;
    saveSettings(next);
    this.syncGains();

    if (this.unlocked) {
      if (next.bgmEnabled) {
        this.startBgmLoop();
      } else {
        this.stopBgmLoop();
      }
    }

    return this.getSettings();
  }

  /**
   * Call on first user gesture (click / keydown) to unlock Web Audio API and begin BGM if enabled.
   */
  public unlock(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    this.unlocked = true;
    this.syncGains();

    if (this.settings.bgmEnabled) {
      this.startBgmLoop();
    }

    return true;
  }

  public dispose(): void {
    this.stopBgmLoop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;
    this.unlocked = false;
  }

  // ==================== PUBLIC SOUND FX METHODS ====================

  public playCardSelect(selecting = true): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Crisp paper flick burst
    this.triggerNoiseBurst(ctx, this.sfxGain, now, {
      duration: 0.045,
      filterFreq: selecting ? 2600 : 1800,
      filterType: 'bandpass',
      q: 1.8,
      gain: 0.24,
    });

    // Subtle tonal wooden tick
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(selecting ? 620 : 440, now);
    osc.frequency.exponentialRampToValueAtTime(selecting ? 880 : 320, now + 0.04);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playCardSort(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Quick 6-card riffle cascade
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.028;
      this.triggerNoiseBurst(ctx, this.sfxGain, t, {
        duration: 0.032,
        filterFreq: 1900 + i * 240,
        filterType: 'bandpass',
        q: 2.2,
        gain: 0.16,
      });
    }
  }

  public playDealShuffle(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Authentic deck riffle sweep
    for (let i = 0; i < 10; i++) {
      const t = now + i * 0.034;
      this.triggerNoiseBurst(ctx, this.sfxGain, t, {
        duration: 0.04,
        filterFreq: 1400 + i * 160,
        filterType: 'bandpass',
        q: 1.6,
        gain: 0.22 - i * 0.012,
      });
    }
  }

  public playOpenRun(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // 4-card cascade slap onto felt
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.045;
      this.triggerCardFeltSlap(ctx, this.sfxGain, t, 0.22);
    }

    // Warm uplifting opening triad (C5 - E5 - G5)
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      this.triggerMarimbaNote(ctx, this.sfxGain!, freq, now + 0.05 + idx * 0.055, 0.32, 0.16);
    });
  }

  public playMeld(isSet = false): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      this.triggerCardFeltSlap(ctx, this.sfxGain, now + i * 0.042, 0.2);
    }

    // Crisp harmonic confirmation (Sets sound punchy/all-in, Runs sound flowing)
    const notes = isSet ? [440, 554.37, 659.25, 880] : [392, 493.88, 587.33];
    notes.forEach((freq, idx) => {
      this.triggerMarimbaNote(ctx, this.sfxGain!, freq, now + 0.04 + idx * 0.045, 0.26, 0.14);
    });
  }

  public playLayOff(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    this.triggerCardFeltSlap(ctx, this.sfxGain, now, 0.24);
    this.triggerMarimbaNote(ctx, this.sfxGain, 587.33, now + 0.02, 0.18, 0.13);
    this.triggerMarimbaNote(ctx, this.sfxGain, 783.99, now + 0.08, 0.22, 0.13);
  }

  public playDiscardDead(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Soft muted thud onto table
    this.triggerNoiseBurst(ctx, this.sfxGain, now, {
      duration: 0.065,
      filterFreq: 650,
      filterType: 'lowpass',
      q: 1.0,
      gain: 0.25,
    });

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.14);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playTomatoSplat(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    this.triggerNoiseBurst(ctx, this.sfxGain, now, {
      duration: 0.14,
      filterFreq: 780,
      filterType: 'bandpass',
      q: 1.8,
      gain: 0.28,
    });

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.12);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playBute(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Playful descending two-tone sigh ("wah-waah")
    const notes = [
      { start: 311.13, end: 293.66, t: now, dur: 0.22 },
      { start: 261.63, end: 207.65, t: now + 0.21, dur: 0.42 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.start, n.t);
      osc.frequency.exponentialRampToValueAtTime(n.end, n.t + n.dur);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, n.t);
      filter.frequency.exponentialRampToValueAtTime(420, n.t + n.dur);

      g.gain.setValueAtTime(0.0001, n.t);
      g.gain.linearRampToValueAtTime(0.14, n.t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, n.t + n.dur);

      osc.connect(filter).connect(g).connect(this.sfxGain);
      osc.start(n.t);
      osc.stop(n.t + n.dur + 0.02);
    }
  }

  public playError(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Gentle double wooden knock
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.085;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210 - i * 35, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  public playWinFanfare(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Celebratory Cmaj9 arpeggio fanfare
    const fanfare = [523.25, 659.25, 783.99, 987.77, 1046.5];
    fanfare.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      this.triggerMarimbaNote(ctx, this.sfxGain!, freq, t, 0.55, 0.18);
    });
    // Warm final chord bloom
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => {
      this.triggerRhodesTone(ctx, this.sfxGain!, freq, now + 0.38, 1.1, 0.085);
    });
  }

  public playStalemate(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    [392.0, 349.23, 329.63].forEach((freq, idx) => {
      this.triggerRhodesTone(ctx, this.sfxGain!, freq, now + idx * 0.14, 0.5, 0.12);
    });
  }

  public playPttCue(active: boolean): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(active ? 720 : 580, now);
    osc.frequency.exponentialRampToValueAtTime(active ? 980 : 420, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playEmoteSfx(emoteId: EmoteId): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    switch (emoteId) {
      case 'laugh': {
        const pitches = [587.33, 739.99, 587.33, 783.99];
        pitches.forEach((freq, idx) => {
          this.triggerMarimbaNote(ctx, this.sfxGain!, freq, now + idx * 0.07, 0.14, 0.16);
        });
        break;
      }
      case 'colok': {
        this.triggerMarimbaNote(ctx, this.sfxGain, 659.25, now, 0.12, 0.17);
        this.triggerMarimbaNote(ctx, this.sfxGain, 880, now + 0.08, 0.14, 0.17);
        this.triggerMarimbaNote(ctx, this.sfxGain, 987.77, now + 0.16, 0.16, 0.18);
        break;
      }
      case 'gc': {
        this.triggerMarimbaNote(ctx, this.sfxGain, 987.77, now, 0.09, 0.19);
        this.triggerMarimbaNote(ctx, this.sfxGain, 1318.51, now + 0.09, 0.12, 0.21);
        this.triggerMarimbaNote(ctx, this.sfxGain, 1318.51, now + 0.19, 0.14, 0.21);
        break;
      }
      case 'hebat': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          this.triggerMarimbaNote(ctx, this.sfxGain!, freq, now + idx * 0.06, 0.24, 0.17);
        });
        break;
      }
      case 'fire': {
        this.triggerMarimbaNote(ctx, this.sfxGain, 440, now, 0.2, 0.18);
        this.triggerMarimbaNote(ctx, this.sfxGain, 554.37, now + 0.045, 0.22, 0.18);
        this.triggerMarimbaNote(ctx, this.sfxGain, 659.25, now + 0.09, 0.26, 0.2);
        this.triggerMarimbaNote(ctx, this.sfxGain, 880, now + 0.135, 0.3, 0.22);
        break;
      }
      case 'shock': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(840, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.28);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.22, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
        osc.connect(g).connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.32);
        break;
      }
      case 'clap': {
        for (let i = 0; i < 2; i++) {
          this.triggerNoiseBurst(ctx, this.sfxGain, now + i * 0.11, {
            duration: 0.07,
            filterFreq: 2100,
            filterType: 'bandpass',
            q: 1.4,
            gain: 0.34,
          });
        }
        this.triggerMarimbaNote(ctx, this.sfxGain, 783.99, now + 0.12, 0.24, 0.14);
        break;
      }
      case 'shush': {
        this.triggerNoiseBurst(ctx, this.sfxGain, now, {
          duration: 0.26,
          filterFreq: 3200,
          filterType: 'bandpass',
          q: 2.2,
          gain: 0.22,
        });
        break;
      }
      case 'salty': {
        const notes = [246.94, 185.0];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const g = ctx.createGain();
          const t = now + idx * 0.16;
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.84, t + 0.22);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(750, t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.14, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
          osc.connect(filter).connect(g).connect(this.sfxGain!);
          osc.start(t);
          osc.stop(t + 0.26);
        });
        break;
      }
    }
  }

  /** Playful RT inauguration fanfare: rubber stamp thump + celebratory marimba run. */
  public playRtCrowned(): void {
    const ctx = this.getReadySfxContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Stamp slam impact
    this.triggerCardFeltSlap(ctx, this.sfxGain, now, 0.38);
    this.triggerRimClick(ctx, this.sfxGain, now + 0.04, 0.2);

    // Upbeat inauguration arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + 0.14 + idx * 0.075;
      this.triggerMarimbaNote(ctx, this.sfxGain!, freq, t, idx === notes.length - 1 ? 0.42 : 0.22, 0.2);
    });
    this.triggerRimClick(ctx, this.sfxGain, now + 0.37, 0.18);
  }

  // ==================== INTERNAL AUDIO ENGINE ====================

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const bgmGain = ctx.createGain();
      const sfxGain = ctx.createGain();

      bgmGain.connect(ctx.destination);
      sfxGain.connect(ctx.destination);

      this.ctx = ctx;
      this.bgmGain = bgmGain;
      this.sfxGain = sfxGain;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      this.syncGains();
      return ctx;
    } catch {
      return null;
    }
  }

  private getReadySfxContext(): AudioContext | null {
    if (!this.settings.sfxEnabled || this.settings.sfxVolume <= 0) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    return ctx;
  }

  private syncGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.bgmGain) {
      const target = this.settings.bgmEnabled ? this.settings.bgmVolume * 0.5 : 0;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(target, now, 0.06);
    }
    if (this.sfxGain) {
      const target = this.settings.sfxEnabled ? this.settings.sfxVolume : 0;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(target, now, 0.02);
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-ish noise filter for natural paper & brush textures
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    return buffer;
  }

  // ==================== BGM LOOKAHEAD SCHEDULER ====================

  private startBgmLoop(): void {
    if (this.bgmTimer !== null || !this.ctx || !this.settings.bgmEnabled) return;

    this.nextNoteTime = this.ctx.currentTime + 0.08;
    const scheduleAheadTime = 0.22; // seconds
    const stepDuration = 60 / 96 / 2; // 96 BPM cozy bossa-lounge, eighth-note steps (~0.3125s)

    const tick = () => {
      if (!this.ctx || !this.bgmGain || !this.settings.bgmEnabled) return;
      if (this.ctx.state !== 'running') {
        this.nextNoteTime = this.ctx.currentTime + 0.1;
        return;
      }

      while (this.nextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
        this.scheduleLoungeStep(this.ctx, this.bgmGain, this.currentBar, this.currentStep, this.nextNoteTime, stepDuration);
        this.nextNoteTime += stepDuration;
        this.currentStep++;
        if (this.currentStep >= 8) {
          this.currentStep = 0;
          this.currentBar = (this.currentBar + 1) % LOUNGE_PROGRESSION.length;
        }
      }
    };

    this.bgmTimer = window.setInterval(tick, 80);
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleLoungeStep(
    ctx: AudioContext,
    dest: GainNode,
    barIdx: number,
    step: number,
    time: number,
    stepDur: number
  ): void {
    const bar = LOUNGE_PROGRESSION[barIdx]!;

    // 1. Soft acoustic bossa bass on beat 1 (step 0) and syncopated 3 (step 4 & 7)
    if (step === 0) {
      this.triggerAcousticBass(ctx, dest, bar.bass, time, stepDur * 3.4, 0.24);
    } else if (step === 4) {
      this.triggerAcousticBass(ctx, dest, bar.bassFifth, time, stepDur * 2.5, 0.19);
    } else if (step === 7) {
      this.triggerAcousticBass(ctx, dest, bar.bass, time, stepDur * 0.9, 0.12);
    }

    // 2. Warm Rhodes chord comping on bossa rhythm (steps 0, 3, 6)
    if (CHORD_TRIGGERS.has(step)) {
      const dur = step === 0 ? stepDur * 2.6 : stepDur * 1.9;
      const amp = step === 0 ? 0.068 : 0.05;
      bar.chord.forEach((freq, i) => {
        // Gentle guitar/Rhodes strum stagger (12ms per voice)
        this.triggerRhodesTone(ctx, dest, freq, time + i * 0.012, dur, amp);
      });
    }

    // 3. Soft brushed shaker on every eighth note
    const shakerLevel = SHAKER_ACCENTS[step] ?? 0.3;
    this.triggerNoiseBurst(ctx, dest, time, {
      duration: 0.04,
      filterFreq: 5400,
      filterType: 'highpass',
      q: 0.9,
      gain: 0.032 * shakerLevel,
    });

    // 4. Subtle woody rim-click on bossa clave accents (step 2 & step 5 on alternating bars)
    if ((barIdx % 2 === 0 && (step === 2 || step === 5)) || (barIdx % 2 === 1 && step === 4)) {
      this.triggerRimClick(ctx, dest, time, 0.05);
    }

    // 5. Gentle occasional acoustic melody note (sparse & relaxing!)
    if (step === 2 || (barIdx % 2 === 1 && step === 6)) {
      const noteFreq = bar.melodyPool[(barIdx + step) % bar.melodyPool.length]!;
      this.triggerMarimbaNote(ctx, dest, noteFreq, time, stepDur * 2.2, 0.048);
    }
  }

  // ==================== INSTRUMENT SYNTH VOICES ====================

  private triggerRhodesTone(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, time);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.16, time);
    overtoneGain.gain.exponentialRampToValueAtTime(0.01, time + duration * 0.5);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, time);
    filter.frequency.exponentialRampToValueAtTime(680, time + duration);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    overtone.connect(overtoneGain).connect(filter);
    filter.connect(g).connect(dest);

    osc.start(time);
    overtone.start(time);
    osc.stop(time + duration + 0.03);
    overtone.stop(time + duration + 0.03);
  }

  private triggerAcousticBass(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.exponentialRampToValueAtTime(160, time + duration);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter).connect(g).connect(dest);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  private triggerMarimbaNote(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    time: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(g).connect(dest);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private triggerRimClick(
    ctx: AudioContext,
    dest: GainNode,
    time: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, time);
    osc.frequency.exponentialRampToValueAtTime(520, time + 0.025);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.03);

    osc.connect(g).connect(dest);
    osc.start(time);
    osc.stop(time + 0.035);
  }

  private triggerCardFeltSlap(
    ctx: AudioContext,
    dest: GainNode,
    time: number,
    peakGain: number
  ): void {
    // Paper snap + warm felt body thump
    this.triggerNoiseBurst(ctx, dest, time, {
      duration: 0.055,
      filterFreq: 1850,
      filterType: 'bandpass',
      q: 1.4,
      gain: peakGain,
    });
    const thump = ctx.createOscillator();
    const g = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(160, time);
    thump.frequency.exponentialRampToValueAtTime(75, time + 0.06);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain * 0.55, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    thump.connect(g).connect(dest);
    thump.start(time);
    thump.stop(time + 0.08);
  }

  private triggerNoiseBurst(
    ctx: AudioContext,
    dest: GainNode,
    time: number,
    opts: {
      duration: number;
      filterFreq: number;
      filterType: BiquadFilterType;
      q: number;
      gain: number;
    }
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(opts.filterFreq, time);
    filter.Q.setValueAtTime(opts.q, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(opts.gain, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + opts.duration);

    src.connect(filter).connect(g).connect(dest);
    src.start(time);
    src.stop(time + opts.duration + 0.01);
  }
}

export const soundEngine = new NgebokSoundEngine();
