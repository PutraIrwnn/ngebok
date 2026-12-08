import type { HandSortMode } from './sort';
import type { BotPersonaId, GameState, SoloDifficulty } from './types';

const SOLO_SESSION_STORAGE_KEY = 'ngebok_solo_session_v1';
export const SOLO_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface SavedSoloSession {
  screen: 'HOME' | 'GAME';
  playerName: string;
  targetScore: 100 | 150 | 200;
  wildcardPointValue: number;
  botSpeedMs: number;
  soloDifficulty: SoloDifficulty;
  extremeSquad: [BotPersonaId, BotPersonaId, BotPersonaId];
  sortMode: HandSortMode;
  gameState: GameState;
  savedAt: number;
}

export function loadSavedSoloSession(): SavedSoloSession | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SOLO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSoloSession>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.gameState ||
      !Array.isArray(parsed.gameState.players) ||
      parsed.gameState.players.length !== 4
    ) {
      return null;
    }
    if (
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt > SOLO_SESSION_MAX_AGE_MS
    ) {
      saveSoloSession(null);
      return null;
    }
    return parsed as SavedSoloSession;
  } catch {
    return null;
  }
}

export function saveSoloSession(session: SavedSoloSession | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!session) {
      window.localStorage.removeItem(SOLO_SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(SOLO_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or private mode failures
  }
}
