import { describe, it, expect } from 'vitest';
import { NgebokSoundEngine } from '../../src/audio/soundEngine';

describe('soundEngine', () => {
  it('clamps volumes within [0, 1] and updates BGM/SFX flags cleanly', () => {
    const engine = new NgebokSoundEngine({
      bgmEnabled: true,
      sfxEnabled: true,
      bgmVolume: 0.4,
      sfxVolume: 0.8,
    });

    const updated = engine.updateSettings({
      bgmEnabled: false,
      bgmVolume: 1.8,
      sfxVolume: -0.5,
    });

    expect(updated.bgmEnabled).toBe(false);
    expect(updated.sfxEnabled).toBe(true);
    expect(updated.bgmVolume).toBe(1);
    expect(updated.sfxVolume).toBe(0);
    engine.dispose();
  });

  it('safely no-ops all playback methods in Node/headless environment without AudioContext', () => {
    const engine = new NgebokSoundEngine();
    expect(() => {
      engine.unlock();
      engine.playCardSelect(true);
      engine.playCardSelect(false);
      engine.playCardSort();
      engine.playDealShuffle();
      engine.playOpenRun();
      engine.playMeld(false);
      engine.playMeld(true);
      engine.playLayOff();
      engine.playDiscardDead();
      engine.playBute();
      engine.playError();
      engine.playWinFanfare();
      engine.playStalemate();
      engine.dispose();
    }).not.toThrow();
  });
});
