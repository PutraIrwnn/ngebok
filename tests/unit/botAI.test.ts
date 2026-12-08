import { describe, it, expect } from 'vitest';
import { chooseBotOpeningMove, chooseBotTurnAction } from '../../src/engine/botAI';
import {
  applyTurnAction,
  createMatch,
  declareBute,
  startNextRound,
  submitOpeningRun,
} from '../../src/engine/gameEngine';
import type { Card, StandardRank } from '../../src/engine/types';

function c(
  rank: Card['rank'],
  suit: Card['suit'],
  copy = '1',
  pohRank: StandardRank = 'K'
): Card {
  const isWildcard = rank === 'JOKER' || rank === pohRank;
  const pointValue =
    isWildcard || rank === 'A' || rank === 'J' || rank === 'Q' || rank === 'K'
      ? 10
      : Number(rank);
  return { id: `${rank}-${suit}-${copy}`, suit, rank, isWildcard, pointValue };
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('botAI: Full game fuzz & invariant verification', () => {
  it('completes 50 full random rounds with 4 bots with zero illegal moves and zero deadlocks', () => {
    const rng = mulberry32(20261203);
    let state = createMatch({ targetScore: 150, rng });

    for (let round = 1; round <= 50; round++) {
      let safetySteps = 0;

      while (state.phase !== 'ROUND_OVER') {
        safetySteps++;
        if (safetySteps > 400) {
          throw new Error(`Deadlock detected on round ${round}, phase ${state.phase}`);
        }

        const current = state.players[state.currentTurnIndex]!;

        if (state.phase === 'OPENING') {
          const openingDecision = chooseBotOpeningMove(current.hand);
          if (openingDecision.type === 'BUTE') {
            state = declareBute(state, current.id, rng);
          } else {
            state = submitOpeningRun(
              state,
              current.id,
              openingDecision.cardIds,
              openingDecision.startVal,
              rng
            );
          }
        } else {
          const action = chooseBotTurnAction(state, current.id);
          state = applyTurnAction(state, current.id, action);
        }
      }

      // Verify round summary integrity
      expect(state.lastRoundSummary).not.toBeNull();
      expect(state.lastRoundSummary?.roundNumber).toBe(round);

      if (round < 50) {
        state = startNextRound(state, rng);
      }
    }

    // After 50 rounds, confirm scores evolved and dealer tracking works without NaN
    for (const p of state.players) {
      expect(Number.isFinite(p.totalScore)).toBe(true);
    }
  });

  it('conserves Poh/Joker wildcards during Opening instead of dumping 4 wildcards into one bloated run', () => {
    const hand = [
      c('4', 'SPADES'),
      c('6', 'SPADES'),
      c('9', 'SPADES'),
      c('10', 'SPADES'),
      c('Q', 'SPADES'),
      c('K', 'CLUBS', 'p1', 'K'), // Poh
      c('K', 'DIAMONDS', 'p2', 'K'), // Poh
      c('K', 'HEARTS', 'p3', 'K'), // Poh
      c('JOKER', 'JOKER', 'j1', 'K'), // Joker
      c('7', 'HEARTS'),
      c('2', 'CLUBS'),
    ];

    const decision = chooseBotOpeningMove(hand);
    expect(decision.type).toBe('OPEN_RUN');
    if (decision.type === 'OPEN_RUN') {
      const cardById = new Map(hand.map((x) => [x.id, x]));
      const wildsUsed = decision.cardIds.filter((id) => cardById.get(id)?.isWildcard).length;
      // Should use only 1 wildcard (e.g., 9-10-[Wild]-Q♠) and save the other 3 wildcards!
      expect(wildsUsed).toBeLessThanOrEqual(1);
    }
  });

  it('prefers 0-wildcard opening run when a natural opening run exists', () => {
    const hand = [
      c('4', 'SPADES'),
      c('5', 'SPADES'),
      c('6', 'SPADES'),
      c('7', 'SPADES'),
      c('9', 'SPADES'),
      c('K', 'CLUBS', 'p1', 'K'),
      c('JOKER', 'JOKER', 'j1', 'K'),
    ];

    const decision = chooseBotOpeningMove(hand);
    expect(decision.type).toBe('OPEN_RUN');
    if (decision.type === 'OPEN_RUN') {
      const cardById = new Map(hand.map((x) => [x.id, x]));
      const wildsUsed = decision.cardIds.filter((id) => cardById.get(id)?.isWildcard).length;
      expect(wildsUsed).toBe(0);
    }
  });

  it('conserves wildcards during normal turns when hand still has other cards to meld', () => {
    const hand = [
      c('4', 'SPADES'),
      c('6', 'SPADES'),
      c('9', 'SPADES'),
      c('10', 'SPADES'),
      c('Q', 'SPADES'),
      c('K', 'CLUBS', 'p1', 'K'),
      c('K', 'DIAMONDS', 'p2', 'K'),
      c('K', 'HEARTS', 'p3', 'K'),
      c('JOKER', 'JOKER', 'j1', 'K'),
      c('7', 'HEARTS'),
      c('2', 'CLUBS'),
    ];

    const base = createMatch({ rng: () => 0.4 });
    const state = {
      ...base,
      phase: 'PLAYING' as const,
      currentTurnIndex: 1,
      currentPohRank: 'K' as const,
      tableMelds: [],
      players: base.players.map((p, idx) =>
        idx === 1 ? { ...p, hand, hasOpened: true, isBute: false } : p
      ),
    };

    const action = chooseBotTurnAction(state, 'p2');
    expect(action.type).not.toBe('DISCARD_DEAD');
    if (action.type !== 'DISCARD_DEAD') {
      const cardById = new Map(hand.map((x) => [x.id, x]));
      const wildsUsed = action.cardIds.filter((id) => cardById.get(id)?.isWildcard).length;
      // Must NOT dump 3-4 wildcards just to stretch one run!
      expect(wildsUsed).toBeLessThanOrEqual(2);
    }
  });

  it('never splits Joker onto opposite ends when laying off onto a table Run (3-4-5-6♣ + 7♣ + Joker -> 3-8♣)', () => {
    const clubs36Cards = [
      c('3', 'CLUBS', 't1'),
      c('4', 'CLUBS', 't2'),
      c('5', 'CLUBS', 't3'),
      c('6', 'CLUBS', 't4'),
    ];
    const hand = [c('7', 'CLUBS', 'h1'), c('JOKER', 'JOKER', 'j1', 'K')];

    const base = createMatch({ rng: () => 0.4 });
    const state = {
      ...base,
      phase: 'PLAYING' as const,
      currentTurnIndex: 1,
      currentPohRank: 'K' as const,
      tableMelds: [
        {
          id: 'r1-m1',
          type: 'RUN' as const,
          ownerId: 'p1',
          isTouchedByOther: true,
          isLockedHigh: false,
          suit: 'CLUBS' as const,
          cards: clubs36Cards,
          runSlots: [
            { value: 3, card: clubs36Cards[0]! },
            { value: 4, card: clubs36Cards[1]! },
            { value: 5, card: clubs36Cards[2]! },
            { value: 6, card: clubs36Cards[3]! },
          ],
        },
      ],
      players: base.players.map((p, idx) =>
        idx === 1 ? { ...p, hand, hasOpened: true, isBute: false } : p
      ),
    };

    const action = chooseBotTurnAction(state, 'p2');
    expect(action.type).toBe('LAY_OFF_RUN');
    if (action.type === 'LAY_OFF_RUN') {
      expect(action.startVal).toBe(3); // 3-4-5-6-7-[Joker=8], NEVER 2-3-4-5-6-7!
    }
  });

  it('supports Easy / Medium / Hard / Extreme tiers and triggers Hazri 5th Joker & Ikwan Americano puke', () => {
    // 1. Trigger Hazri's sneaky 5th Joker on dead discard in EXTREME mode
    const base = createMatch({
      targetScore: 150,
      soloDifficulty: 'EXTREME',
      botPersonas: ['hazri', 'ikwan', 'yoga'],
      rng: mulberry32(99),
    });

    const hazriIsolatedHand = [c('2', 'CLUBS', 'x1', 'K'), c('9', 'SPADES', 'x2', 'K')];
    const ikwanWinHand = [
      c('5', 'HEARTS', 'i1', 'K'),
      c('6', 'HEARTS', 'i2', 'K'),
      c('7', 'HEARTS', 'i3', 'K'),
    ];

    const riggedPlaying = {
      ...base,
      phase: 'PLAYING' as const,
      currentTurnIndex: 1, // Hazri (p2)
      tableMelds: [],
      players: base.players.map((p, idx) =>
        idx === 1
          ? { ...p, hand: hazriIsolatedHand, hasOpened: true, isBute: false, hazriCheatUsedThisRound: false }
          : idx === 2
            ? { ...p, hand: ikwanWinHand, hasOpened: true, isBute: false }
            : { ...p, hand: [c('10', 'DIAMONDS', String(idx), 'K'), c('J', 'SPADES', String(idx), 'K')], hasOpened: true, isBute: false }
      ),
    };

    const hazriAction = chooseBotTurnAction(riggedPlaying, 'p2', 'EXTREME', 'hazri');
    expect(hazriAction.type).toBe('DISCARD_DEAD');
    const afterHazri = applyTurnAction(riggedPlaying, 'p2', hazriAction);

    const hazriUpdated = afterHazri.players[1]!;
    expect(hazriUpdated.hazriCheatUsedThisRound).toBe(true);
    expect(hazriUpdated.hand.some((card) => card.id === 'joker-5-hazri-r1')).toBe(true);
    expect(afterHazri.lastExtremeEvent?.personaId).toBe('hazri');

    // 2. Next turn is Ikwan (p3) -> empties his last 3 cards -> wins & triggers Americano puke!
    const ikwanAction = chooseBotTurnAction(afterHazri, 'p3', 'EXTREME', 'ikwan');
    expect(ikwanAction.type).toBe('NEW_RUN');
    const afterIkwan = applyTurnAction(afterHazri, 'p3', ikwanAction);

    expect(afterIkwan.phase).toBe('ROUND_OVER');
    expect(afterIkwan.lastRoundSummary?.winnerId).toBe('p3');
    expect(afterIkwan.lastExtremeEvent?.personaId).toBe('ikwan');
    expect(
      afterIkwan.lastRoundSummary?.extremeHighlights?.some((h) => h.personaId === 'ikwan')
    ).toBe(true);
    expect(
      afterIkwan.lastRoundSummary?.extremeHighlights?.some((h) => h.personaId === 'hazri')
    ).toBe(true);

    // 3. Verify 20-round fuzz stability for HARD and EXTREME modes with Rizky/Yoga/Hazri/Ikwan
    const rngHard = mulberry32(424242);
    for (const mode of ['EASY', 'HARD', 'EXTREME'] as const) {
      let s = createMatch({
        targetScore: 150,
        soloDifficulty: mode,
        botPersonas: mode === 'EXTREME' ? ['hazri', 'ikwan', 'rizky'] : undefined,
        rng: rngHard,
      });
      for (let round = 1; round <= 10; round++) {
        let steps = 0;
        while (s.phase !== 'ROUND_OVER') {
          steps++;
          if (steps > 400) throw new Error(`Deadlock in ${mode} round ${round}`);
          const curr = s.players[s.currentTurnIndex]!;
          if (s.phase === 'OPENING') {
            const dec = chooseBotOpeningMove(curr.hand, mode, curr.botPersonaId, rngHard);
            s =
              dec.type === 'BUTE'
                ? declareBute(s, curr.id, rngHard)
                : submitOpeningRun(s, curr.id, dec.cardIds, dec.startVal, rngHard);
          } else {
            const act = chooseBotTurnAction(s, curr.id, mode, curr.botPersonaId, rngHard);
            s = applyTurnAction(s, curr.id, act);
          }
        }
        if (round < 10) s = startNextRound(s, rngHard);
      }
    }
  });
});
