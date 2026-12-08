import { describe, it, expect } from 'vitest';
import { calculateRoundScoring } from '../../src/engine/scoring';
import type { Card, PlayerState, StandardRank } from '../../src/engine/types';

function card(rank: Card['rank'], suit: Card['suit'], pohRank: StandardRank = '3'): Card {
  const isWildcard = rank === 'JOKER' || rank === pohRank;
  const pointValue =
    isWildcard || rank === 'A' || rank === 'J' || rank === 'Q' || rank === 'K'
      ? 10
      : Number(rank);
  return { id: `${rank}-${suit}`, suit, rank, isWildcard, pointValue };
}

function makePlayer(overrides: Partial<PlayerState> & { id: string }): PlayerState {
  return {
    name: overrides.id,
    isBot: overrides.id !== 'p1',
    hand: [],
    deadCards: [],
    isBute: false,
    hasOpened: true,
    finishedViaDiscard: false,
    totalScore: 0,
    hasReachedTargetLimit: false,
    ...overrides,
  };
}

describe('scoring: Round End Points & Dealer Rotation', () => {
  it('applies -50 to pure winner, +50 to Bute, and hand+deadCards points (including Poh=10) to others', () => {
    const players: PlayerState[] = [
      makePlayer({ id: 'p1', totalScore: 20, hand: [], deadCards: [] }), // Pure winner
      makePlayer({ id: 'p2', totalScore: 10, isBute: true, hasOpened: false }), // Bute -> +50
      makePlayer({
        id: 'p3',
        totalScore: 0,
        hand: [card('2', 'SPADES', '3'), card('3', 'HEARTS', '3')], // 2 + 10 (Poh=3!) = 12
        deadCards: [card('K', 'CLUBS', '3'), card('JOKER', 'JOKER', '3')], // 10 + 10 = 20 -> total 32
      }),
      makePlayer({
        id: 'p4',
        totalScore: 40,
        hand: [card('7', 'DIAMONDS', '3')], // 7
        deadCards: [card('A', 'SPADES', '3')], // 10 -> total 17
      }),
    ];

    const res = calculateRoundScoring({
      roundNumber: 1,
      players,
      winnerId: 'p1',
      wonByAllOthersBute: false,
      currentDealerIndex: 0,
      fixedDealerId: null,
      targetScore: 150,
    });

    expect(res.summary.isStalemate).toBe(false);
    expect(res.updatedPlayers.find((p) => p.id === 'p1')?.totalScore).toBe(-30); // 20 - 50
    expect(res.updatedPlayers.find((p) => p.id === 'p2')?.totalScore).toBe(60); // 10 + 50
    expect(res.updatedPlayers.find((p) => p.id === 'p3')?.totalScore).toBe(32);
    expect(res.updatedPlayers.find((p) => p.id === 'p4')?.totalScore).toBe(57); // 40 + 17

    // Normal phase: highest score (p2 = 60) becomes next dealer, pure winner (p1 = -50) goes first
    expect(res.nextDealerIndex).toBe(1);
    expect(res.fixedDealerId).toBeNull();
    expect(res.summary.nextFirstPlayerId).toBe('p1');
  });

  it('gives NO -50 bonus on Stalemate even when all hands are empty via discard', () => {
    const players: PlayerState[] = [
      makePlayer({
        id: 'p1',
        totalScore: 0,
        hand: [],
        deadCards: [card('5', 'SPADES', '9')], // +5
        finishedViaDiscard: true,
      }),
      makePlayer({
        id: 'p2',
        totalScore: 0,
        hand: [],
        deadCards: [card('8', 'HEARTS', '9')], // +8
        finishedViaDiscard: true,
      }),
      makePlayer({ id: 'p3', totalScore: 0, isBute: true, hasOpened: false }), // +50
      makePlayer({
        id: 'p4',
        totalScore: 0,
        hand: [],
        deadCards: [card('A', 'CLUBS', '9')], // +10
        finishedViaDiscard: true,
      }),
    ];

    const res = calculateRoundScoring({
      roundNumber: 2,
      players,
      winnerId: null,
      wonByAllOthersBute: false,
      currentDealerIndex: 0,
      fixedDealerId: null,
      targetScore: 150,
    });

    expect(res.summary.isStalemate).toBe(true);
    expect(res.updatedPlayers.find((p) => p.id === 'p1')?.totalScore).toBe(5);
    expect(res.updatedPlayers.find((p) => p.id === 'p2')?.totalScore).toBe(8);
    expect(res.updatedPlayers.find((p) => p.id === 'p3')?.totalScore).toBe(50);
    expect(res.updatedPlayers.find((p) => p.id === 'p4')?.totalScore).toBe(10);
    expect(res.summary.nextFirstPlayerId).toBe('p1');
  });

  it('picks lowest round scorer (e.g. 2 points vs 17 points) as nextFirstPlayerId regardless of dealer', () => {
    const players: PlayerState[] = [
      makePlayer({
        id: 'p1',
        totalScore: 0,
        hand: [card('A', 'SPADES', '9'), card('7', 'HEARTS', '9')], // +17
      }),
      makePlayer({
        id: 'p2',
        totalScore: 0,
        hand: [card('K', 'DIAMONDS', '9'), card('Q', 'CLUBS', '9')], // +20
      }),
      makePlayer({
        id: 'p3',
        totalScore: 0,
        isBute: true, // +50
        hasOpened: false,
      }),
      makePlayer({
        id: 'p4',
        totalScore: 0,
        hand: [card('2', 'CLUBS', '9')], // +2 (smallest!)
      }),
    ];

    const res = calculateRoundScoring({
      roundNumber: 1,
      players,
      winnerId: null,
      wonByAllOthersBute: false,
      currentDealerIndex: 0, // p1 dealt round 1
      fixedDealerId: null,
      targetScore: 150,
    });

    expect(res.summary.nextDealerId).toBe('p3'); // +50 deals next
    expect(res.summary.nextFirstPlayerId).toBe('p4'); // +2 goes first next!
  });

  it('crowns Ketua RT at >= targetScore, deals next immediately, resets all scores to 0, and transfers on next >= targetScore', () => {
    // Round 1: p2 crosses 150 (120 + 50 = 170) -> becomes Ketua RT, deals next, all scores reset to 0
    const r1Players: PlayerState[] = [
      makePlayer({ id: 'p1', totalScore: 100 }),
      makePlayer({ id: 'p2', totalScore: 120, isBute: true, hasOpened: false }), // 170 >= 150!
      makePlayer({ id: 'p3', totalScore: 140, hand: [card('5', 'SPADES', '9')] }), // 145
      makePlayer({ id: 'p4', totalScore: 50, hand: [card('4', 'CLUBS', '9')] }), // 54
    ];

    const r1 = calculateRoundScoring({
      roundNumber: 3,
      players: r1Players,
      winnerId: 'p1',
      wonByAllOthersBute: false,
      currentDealerIndex: 0,
      fixedDealerId: null,
      targetScore: 150,
    });
    expect(r1.fixedDealerId).toBe('p2');
    expect(r1.nextDealerIndex).toBe(1);
    expect(r1.summary.scoresResetToZero).toBe(true);
    expect(r1.summary.newlyCrownedRt?.playerId).toBe('p2');
    expect(r1.summary.newlyCrownedRt?.reachedScore).toBe(170);
    expect(r1.summary.newlyCrownedRt?.title.length).toBeGreaterThan(0);
    expect(r1.summary.newlyCrownedRt?.quip.length).toBeGreaterThan(0);
    expect(r1.summary.scores.find((s) => s.playerId === 'p2')?.preResetTotal).toBe(170);
    // All cumulative scores reset back to 0!
    for (const p of r1.updatedPlayers) {
      expect(p.totalScore).toBe(0);
      expect(p.hasReachedTargetLimit).toBe(false);
    }

    // Round 2: starting from 0, p3 gains 10 (< 150). p2 stays Ketua RT and scores do not reset!
    const r2Players: PlayerState[] = r1.updatedPlayers.map((p) => {
      if (p.id === 'p2') return { ...p, isBute: false, hasOpened: true, hand: [], deadCards: [] };
      if (p.id === 'p3') return { ...p, hand: [card('K', 'HEARTS', '9')], deadCards: [] }; // +10
      return { ...p, hand: [], deadCards: [] };
    });

    const r2 = calculateRoundScoring({
      roundNumber: 4,
      players: r2Players,
      winnerId: 'p2',
      wonByAllOthersBute: false,
      currentDealerIndex: r1.nextDealerIndex,
      fixedDealerId: r1.fixedDealerId,
      targetScore: 150,
    });
    expect(r2.fixedDealerId).toBe('p2');
    expect(r2.nextDealerIndex).toBe(1);
    expect(r2.summary.scoresResetToZero).toBe(false);
    expect(r2.summary.newlyCrownedRt).toBeNull();
    expect(r2.updatedPlayers.find((p) => p.id === 'p2')?.totalScore).toBe(-50);
    expect(r2.updatedPlayers.find((p) => p.id === 'p3')?.totalScore).toBe(10);

    // Round 3: p3 gets +140 (10 + 140 = 150 >= 150) -> p3 takes over as Ketua RT & all scores reset to 0!
    const r3Players: PlayerState[] = r2.updatedPlayers.map((p) => {
      if (p.id === 'p3') {
        return {
          ...p,
          isBute: false,
          hasOpened: true,
          hand: Array.from({ length: 14 }, () => card('K', 'SPADES', '9')), // +140 -> total 150
          deadCards: [],
        };
      }
      return { ...p, hand: [], deadCards: [] };
    });

    const r3 = calculateRoundScoring({
      roundNumber: 5,
      players: r3Players,
      winnerId: 'p1',
      wonByAllOthersBute: false,
      currentDealerIndex: r2.nextDealerIndex,
      fixedDealerId: r2.fixedDealerId,
      targetScore: 150,
    });
    expect(r3.fixedDealerId).toBe('p3');
    expect(r3.nextDealerIndex).toBe(2);
    expect(r3.summary.scoresResetToZero).toBe(true);
    expect(r3.summary.newlyCrownedRt?.playerId).toBe('p3');
    expect(r3.summary.newlyCrownedRt?.reachedScore).toBe(150);
    for (const p of r3.updatedPlayers) {
      expect(p.totalScore).toBe(0);
    }
  });
});
