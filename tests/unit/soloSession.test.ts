import { describe, expect, it, beforeEach } from 'vitest';
import { createMatch } from '../../src/engine/gameEngine';
import {
  loadSavedSoloSession,
  saveSoloSession,
  SOLO_SESSION_MAX_AGE_MS,
} from '../../src/engine/soloSession';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('soloSession: Solo match persistence across app close/reopen', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: createMemoryStorage() },
      writable: true,
      configurable: true,
    });
  });

  it('saves and restores active Solo GAME session cleanly', () => {
    const match = createMatch({
      targetScore: 150,
      wildcardPointValue: 10,
      soloDifficulty: 'EXTREME',
      botPersonas: ['hazri', 'ikwan', 'yoga'],
    });
    saveSoloSession({
      screen: 'GAME',
      playerName: 'Putra',
      targetScore: 150,
      wildcardPointValue: 10,
      botSpeedMs: 900,
      soloDifficulty: 'EXTREME',
      extremeSquad: ['hazri', 'ikwan', 'yoga'],
      sortMode: 'SUIT',
      gameState: match,
      savedAt: Date.now(),
    });

    const loaded = loadSavedSoloSession();
    expect(loaded).not.toBeNull();
    expect(loaded?.screen).toBe('GAME');
    expect(loaded?.playerName).toBe('Putra');
    expect(loaded?.soloDifficulty).toBe('EXTREME');
    expect(loaded?.gameState.players).toHaveLength(4);
  });

  it('clears and returns null for expired Solo sessions', () => {
    const match = createMatch({ targetScore: 150, wildcardPointValue: 10 });
    saveSoloSession({
      screen: 'GAME',
      playerName: 'Putra',
      targetScore: 150,
      wildcardPointValue: 10,
      botSpeedMs: 900,
      soloDifficulty: 'MEDIUM',
      extremeSquad: ['hazri', 'ikwan', 'yoga'],
      sortMode: 'DEALT',
      gameState: match,
      savedAt: Date.now() - SOLO_SESSION_MAX_AGE_MS - 1000,
    });

    expect(loadSavedSoloSession()).toBeNull();
  });
});
