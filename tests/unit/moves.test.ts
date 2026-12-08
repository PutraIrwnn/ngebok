import { describe, it, expect } from 'vitest';
import { canPlayerOpen, findOpeningRunCandidates, hasAnyLegalPlay } from '../../src/engine/moves';
import type { Card, StandardRank, StandardSuit, TableMeld } from '../../src/engine/types';

function card(
  rank: Card['rank'],
  suit: Card['suit'],
  idSuffix = '1',
  pohRank: StandardRank = '9'
): Card {
  const isWildcard = rank === 'JOKER' || rank === pohRank;
  const pointValue =
    isWildcard || rank === 'A' || rank === 'J' || rank === 'Q' || rank === 'K'
      ? 10
      : Number(rank);
  return {
    id: `${rank}-${suit}-${idSuffix}`,
    suit,
    rank,
    isWildcard,
    pointValue,
  };
}

function makeRunMeld(
  suit: StandardSuit,
  startVal: number,
  cards: Card[],
  ownerId = 'p1',
  isTouchedByOther = false
): TableMeld {
  const runSlots = cards.map((c, idx) => ({ value: startVal + idx, card: c }));
  const endVal = startVal + cards.length - 1;
  return {
    id: `meld-run-${suit}-${startVal}`,
    type: 'RUN',
    ownerId,
    isTouchedByOther,
    isLockedHigh: endVal === 14,
    cards,
    suit,
    runSlots,
  };
}

function makeSetMeld(setRank: StandardRank, cards: Card[], ownerId = 'p1'): TableMeld {
  return {
    id: `meld-set-${setRank}`,
    type: 'SET',
    ownerId,
    isTouchedByOther: false,
    isLockedHigh: false,
    cards,
    setRank,
  };
}

describe('moves: Opening Phase detection (canPlayerOpen)', () => {
  it('detects natural 4-card run and gap-filled wildcard 4-card run', () => {
    const handNatural = [
      card('2', 'SPADES'),
      card('3', 'SPADES'),
      card('4', 'SPADES'),
      card('5', 'SPADES'),
      card('K', 'HEARTS'),
    ];
    expect(canPlayerOpen(handNatural)).toBe(true);
    expect(findOpeningRunCandidates(handNatural).length).toBeGreaterThanOrEqual(1);

    const handGapWild = [
      card('4', 'CLUBS'),
      card('7', 'CLUBS'),
      card('9', 'HEARTS', 'poh1', '9'),
      card('JOKER', 'JOKER', 'j1', '9'),
    ];
    expect(canPlayerOpen(handGapWild)).toBe(true);
  });

  it('returns false when player only has 3-card run, sets, or 100% wildcards', () => {
    const handOnlyThree = [
      card('4', 'SPADES'),
      card('5', 'SPADES'),
      card('6', 'SPADES'),
      card('K', 'HEARTS'),
      card('K', 'CLUBS'),
      card('K', 'DIAMONDS'),
    ];
    expect(canPlayerOpen(handOnlyThree)).toBe(false);

    const handAllWild = [
      card('9', 'SPADES', '1', '9'),
      card('9', 'HEARTS', '2', '9'),
      card('JOKER', 'JOKER', '3', '9'),
      card('JOKER', 'JOKER', '4', '9'),
    ];
    expect(canPlayerOpen(handAllWild)).toBe(false);

    const handWrapOnly = [
      card('Q', 'SPADES'),
      card('K', 'SPADES'),
      card('A', 'SPADES'),
      card('2', 'SPADES'),
    ];
    expect(canPlayerOpen(handWrapOnly)).toBe(false);
  });
});

describe('moves: Legal Play detection (Action C gate)', () => {
  it('ignores Self-Locked runs so player is correctly considered stuck (buntu)', () => {
    const ownRun = makeRunMeld(
      'SPADES',
      4,
      [card('4', 'SPADES'), card('5', 'SPADES'), card('6', 'SPADES'), card('7', 'SPADES')],
      'p1',
      false // NOT touched by other yet
    );
    // Player p1 holds 8♠ which would extend ownRun, but ownRun is Self-Locked!
    const hand = [card('8', 'SPADES'), card('2', 'HEARTS')];
    expect(hasAnyLegalPlay(hand, [ownRun], 'p1')).toBe(false);

    // For p2 with the exact same hand, it IS legal!
    expect(hasAnyLegalPlay(hand, [ownRun], 'p2')).toBe(true);
  });

  it('ignores solo-wildcard lay-off possibilities so player holding only Poh + unrelated card is buntu', () => {
    const run = makeRunMeld(
      'SPADES',
      4,
      [card('4', 'SPADES'), card('5', 'SPADES'), card('6', 'SPADES')],
      'p2',
      true
    );
    const set = makeSetMeld('K', [
      card('K', 'SPADES'),
      card('K', 'HEARTS'),
      card('K', 'CLUBS'),
    ]);

    // Player holds 1 Poh + 2♥ (cannot make new 3-card meld, cannot lay off solo Poh, cannot extend Spades run or K set)
    const hand = [card('9', 'DIAMONDS', 'poh', '9'), card('2', 'HEARTS')];
    expect(hasAnyLegalPlay(hand, [run, set], 'p1')).toBe(false);
  });

  it('detects legal wildcard+natural tandem lay-off across gap', () => {
    const run = makeRunMeld(
      'SPADES',
      4,
      [card('4', 'SPADES'), card('5', 'SPADES'), card('6', 'SPADES')],
      'p2',
      true
    );
    // Player holds Poh + 8♠ -> can lay off [Poh=7, 8♠] onto 4-5-6♠!
    const hand = [card('9', 'DIAMONDS', 'poh', '9'), card('8', 'SPADES')];
    expect(hasAnyLegalPlay(hand, [run], 'p1')).toBe(true);
  });

  it('detects legal Set lay-off when holding natural card of matching rank', () => {
    const set = makeSetMeld('7', [
      card('7', 'SPADES'),
      card('7', 'HEARTS'),
      card('7', 'CLUBS'),
    ]);
    expect(hasAnyLegalPlay([card('7', 'DIAMONDS')], [set], 'p1')).toBe(true);
    expect(hasAnyLegalPlay([card('8', 'DIAMONDS')], [set], 'p1')).toBe(false);
  });

  it('detects legal new Set with 1 natural + 2 wildcards', () => {
    const hand = [
      card('5', 'HEARTS'),
      card('9', 'SPADES', 'poh1', '9'),
      card('JOKER', 'JOKER', 'j1', '9'),
    ];
    expect(hasAnyLegalPlay(hand, [], 'p1')).toBe(true);
  });

  it('blocks High-Ace-locked run from counting as a legal high lay-off', () => {
    const highAceRun = makeRunMeld(
      'HEARTS',
      12,
      [card('Q', 'HEARTS'), card('K', 'HEARTS'), card('A', 'HEARTS')],
      'p2',
      true
    );
    // Holding 2♥ cannot wrap onto Q-K-A♥
    expect(hasAnyLegalPlay([card('2', 'HEARTS')], [highAceRun], 'p1')).toBe(false);
    // Holding J♥ CAN lay off on the low end
    expect(hasAnyLegalPlay([card('J', 'HEARTS')], [highAceRun], 'p1')).toBe(true);
  });
});
