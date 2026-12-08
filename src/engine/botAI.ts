import { enumerateLegalPlays, findOpeningRunCandidates } from './moves';
import type { BotPersonaId, Card, GameState, SoloDifficulty, TurnAction } from './types';
import { rankToRunValues } from './validator';

export type BotOpeningDecision =
  | { type: 'BUTE' }
  | { type: 'OPEN_RUN'; cardIds: string[]; startVal: number };

function evaluateHandCohesion(cards: readonly Card[]): number {
  let score = 0;
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i]!;
    if (a.isWildcard || a.rank === 'JOKER') {
      score += 12;
      continue;
    }
    const valsA = rankToRunValues(a.rank);
    for (let j = i + 1; j < cards.length; j++) {
      const b = cards[j]!;
      if (b.isWildcard || b.rank === 'JOKER') continue;
      if (a.rank === b.rank) score += 14;
      if (a.suit === b.suit) {
        const valsB = rankToRunValues(b.rank);
        let minDiff = 99;
        for (const va of valsA) {
          for (const vb of valsB) {
            const d = Math.abs(va - vb);
            if (d > 0 && d < minDiff) minDiff = d;
          }
        }
        if (minDiff === 1) score += 16;
        else if (minDiff === 2) score += 7;
      }
    }
  }
  return score;
}

export function chooseBotOpeningMove(
  hand: readonly Card[],
  difficulty: SoloDifficulty = 'MEDIUM',
  personaId?: BotPersonaId,
  rng: () => number = Math.random
): BotOpeningDecision {
  const candidates = findOpeningRunCandidates(hand);
  if (candidates.length === 0) {
    return { type: 'BUTE' };
  }

  const scored: { cand: (typeof candidates)[number]; score: number }[] = [];

  for (const cand of candidates) {
    // Score only natural cards so wildcards (Poh/Joker) do NOT inflate run length artificially
    const naturals = cand.cards.filter((c) => !c.isWildcard);
    const naturalPoints = naturals.reduce((acc, c) => acc + c.pointValue, 0);

    const wildWeight =
      difficulty === 'EASY'
        ? 10
        : difficulty === 'MEDIUM'
          ? 32
          : personaId === 'hazri'
            ? 26
            : 36;
    const wildPenalty =
      cand.wildcardsUsed * wildWeight + cand.wildcardsUsed * cand.wildcardsUsed * 12;

    let cohesionBonus = 0;
    if (difficulty === 'HARD' || difficulty === 'EXTREME') {
      const usedSet = new Set(cand.cardIds);
      const remaining = hand.filter((c) => !usedSet.has(c.id));
      cohesionBonus = evaluateHandCohesion(remaining) * (personaId === 'rizky' ? 0.65 : 0.45);
    }

    const score =
      naturals.length * 14 +
      naturalPoints * 1.1 +
      (cand.endVal === 14 ? 3 : 0) +
      cohesionBonus -
      wildPenalty;

    scored.push({ cand, score });
  }

  scored.sort((a, b) => b.score - a.score);

  let picked = scored[0]!.cand;
  if (difficulty === 'EASY' && scored.length > 1 && rng() < 0.45) {
    const idx = Math.min(scored.length - 1, 1 + Math.floor(rng() * Math.min(3, scored.length - 1)));
    picked = scored[idx]!.cand;
  }

  return {
    type: 'OPEN_RUN',
    cardIds: picked.cardIds,
    startVal: picked.startVal,
  };
}

function chooseBestDeadCard(
  hand: readonly Card[],
  difficulty: SoloDifficulty,
  rng: () => number
): Card {
  if (hand.length === 1) return hand[0]!;

  const scored: { card: Card; keepScore: number }[] = [];

  for (const card of hand) {
    if (card.isWildcard) {
      scored.push({ card, keepScore: difficulty === 'EASY' ? 200 : 1200 });
      continue;
    }

    let keepScore = 0;
    const myVals = card.rank === 'JOKER' ? [] : rankToRunValues(card.rank);
    const partnerWeight = difficulty === 'HARD' || difficulty === 'EXTREME' ? 22 : 18;
    const adjWeight = difficulty === 'HARD' || difficulty === 'EXTREME' ? 24 : 20;

    for (const other of hand) {
      if (other.id === card.id || other.isWildcard || other.rank === 'JOKER') continue;
      if (other.rank === card.rank) {
        keepScore += partnerWeight;
      }
      if (other.suit === card.suit) {
        const otherVals = rankToRunValues(other.rank);
        let minDiff = 99;
        for (const a of myVals) {
          for (const b of otherVals) {
            const d = Math.abs(a - b);
            if (d > 0 && d < minDiff) minDiff = d;
          }
        }
        if (minDiff === 1) keepScore += adjWeight;
        else if (minDiff === 2) keepScore += 9;
      }
    }

    // Hard/Extreme bots prefer dumping dead cards with higher point liability first if equally isolated
    if (difficulty === 'HARD' || difficulty === 'EXTREME') {
      keepScore -= card.pointValue * 0.25;
    }

    scored.push({ card, keepScore });
  }

  scored.sort((a, b) => a.keepScore - b.keepScore);
  if (difficulty === 'EASY' && scored.length > 2 && rng() < 0.4) {
    const nonWildPool = scored.filter((item) => !item.card.isWildcard);
    if (nonWildPool.length > 1) {
      const idx = Math.floor(rng() * Math.min(3, nonWildPool.length));
      return nonWildPool[idx]!.card;
    }
  }
  return scored[0]!.card;
}

export function chooseBotTurnAction(
  state: GameState,
  playerId: string,
  difficulty: SoloDifficulty = state.soloDifficulty ?? 'MEDIUM',
  personaId?: BotPersonaId,
  rng: () => number = Math.random
): TurnAction {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error(`Player ${playerId} not found`);
  }
  const activePersona = personaId ?? player.botPersonaId;

  const legalPlays = enumerateLegalPlays(player.hand, state.tableMelds, playerId);

  if (legalPlays.length === 0) {
    const deadCard = chooseBestDeadCard(player.hand, difficulty, rng);
    return { type: 'DISCARD_DEAD', cardId: deadCard.id };
  }

  const cardById = new Map(player.hand.map((c) => [c.id, c]));
  const meldById = new Map(state.tableMelds.map((m) => [m.id, m]));

  const scoredPlays: { action: TurnAction; score: number }[] = [];
  const endgameThreshold =
    activePersona === 'ikwan'
      ? 8
      : difficulty === 'HARD' || difficulty === 'EXTREME'
        ? 7
        : 6;
  const endgame = player.hand.length <= endgameThreshold;
  const lookaheadActive = difficulty === 'HARD' || difficulty === 'EXTREME';

  for (const action of legalPlays) {
    if (action.type === 'DISCARD_DEAD') continue;
    const ids = action.cardIds;

    // Instant Pure Victory!
    if (ids.length === player.hand.length) {
      return action;
    }

    let naturalCount = 0;
    let naturalPoints = 0;
    let wildsUsed = 0;
    for (const id of ids) {
      const card = cardById.get(id);
      if (!card) continue;
      if (card.isWildcard) {
        wildsUsed++;
      } else {
        naturalCount++;
        naturalPoints += card.pointValue;
      }
    }

    const baseWildCost =
      difficulty === 'EASY'
        ? 7
        : endgame
          ? 10
          : lookaheadActive
            ? activePersona === 'hazri' && ids.length >= 3
              ? 18
              : activePersona === 'rizky'
                ? 32
                : 28
            : 24;
    const wildPenalty =
      wildsUsed * baseWildCost + wildsUsed * wildsUsed * (difficulty === 'EASY' ? 2 : 9);

    let score = naturalCount * 15 + naturalPoints * 1.1 - wildPenalty;

    if (lookaheadActive) {
      const idSet = new Set(ids);
      const remaining = player.hand.filter((c) => !idSet.has(c.id));
      const cohesionWeight = activePersona === 'rizky' ? 0.78 : 0.52;
      score += evaluateHandCohesion(remaining) * cohesionWeight;
    }

    if (action.type === 'LAY_OFF_RUN') {
      const meld = meldById.get(action.meldId);
      if (meld && meld.ownerId !== playerId && !meld.isTouchedByOther && ids.length === 1) {
        const selfLockPenalty =
          difficulty === 'EASY'
            ? 0
            : activePersona === 'rizky'
              ? 18
              : lookaheadActive
                ? 12
                : 4;
        score -= player.hand.length <= 3 ? 0 : selfLockPenalty;
      }
      if (activePersona === 'yoga' && meld?.ownerId === 'p1') {
        score += 6; // Yoga loves pressuring the human player's table melds
      }
    }

    // Ikwan ("Pendiam Menghanyutkan"): holds back tiny 1-card plays early, prefers sudden multi-card bursts
    if (activePersona === 'ikwan' && !endgame) {
      if (ids.length >= 4) score += 12;
      else if (ids.length === 1) score -= 7;
    }

    // Prefer shedding sets early because of All-In synergy
    if (action.type === 'NEW_SET' || action.type === 'LAY_OFF_SET') {
      score += activePersona === 'yoga' ? 6 : 3;
    }

    scoredPlays.push({ action, score });
  }

  scoredPlays.sort((a, b) => b.score - a.score);

  if (difficulty === 'EASY' && scoredPlays.length > 1 && rng() < 0.35) {
    const idx = Math.min(
      scoredPlays.length - 1,
      1 + Math.floor(rng() * Math.min(2, scoredPlays.length - 1))
    );
    return scoredPlays[idx]!.action;
  }

  return scoredPlays[0]!.action;
}
