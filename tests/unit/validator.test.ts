import { describe, it, expect } from 'vitest';
import {
  findValidRunPlacements,
  validateNewSet,
  findValidRunLayOffs,
  validateSetLayOff,
} from '../../src/engine/validator';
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
    id: 'meld-run-1',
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
    id: 'meld-set-1',
    type: 'SET',
    ownerId,
    isTouchedByOther: false,
    isLockedHigh: false,
    cards,
    setRank,
  };
}

describe('validator: New Run (Seri)', () => {
  it('accepts valid 3-card run and 4-card opening run of same suit', () => {
    const cards = [card('4', 'SPADES'), card('5', 'SPADES'), card('6', 'SPADES')];
    const placements = findValidRunPlacements(cards, 3);
    expect(placements).toHaveLength(1);
    expect(placements[0]?.startVal).toBe(4);
    expect(placements[0]?.endVal).toBe(6);
    expect(placements[0]?.isLockedHigh).toBe(false);

    // Same 3 cards rejected for Opening Phase (minLength = 4)
    expect(findValidRunPlacements(cards, 4)).toHaveLength(0);
  });

  it('rejects 100% wildcard run with zero natural cards', () => {
    const wilds = [
      card('9', 'SPADES', '1', '9'),
      card('9', 'HEARTS', '2', '9'),
      card('JOKER', 'JOKER', '3', '9'),
      card('JOKER', 'JOKER', '4', '9'),
    ];
    expect(findValidRunPlacements(wilds, 3)).toHaveLength(0);
    expect(findValidRunPlacements(wilds, 4)).toHaveLength(0);
  });

  it('rejects mixed suits and duplicate natural ranks', () => {
    expect(
      findValidRunPlacements([card('4', 'SPADES'), card('5', 'HEARTS'), card('6', 'SPADES')], 3)
    ).toHaveLength(0);
    expect(
      findValidRunPlacements(
        [card('4', 'SPADES', '1'), card('4', 'SPADES', '2'), card('5', 'SPADES')],
        3
      )
    ).toHaveLength(0);
  });

  it('supports Low Ace and High Ace, and forbids K-A-2 wrapping', () => {
    const lowAce = findValidRunPlacements(
      [card('A', 'CLUBS'), card('2', 'CLUBS'), card('3', 'CLUBS'), card('4', 'CLUBS')],
      4
    );
    expect(lowAce).toHaveLength(1);
    expect(lowAce[0]?.startVal).toBe(1);
    expect(lowAce[0]?.endVal).toBe(4);
    expect(lowAce[0]?.isLockedHigh).toBe(false);

    const highAce = findValidRunPlacements(
      [card('J', 'HEARTS'), card('Q', 'HEARTS'), card('K', 'HEARTS'), card('A', 'HEARTS')],
      4
    );
    expect(highAce).toHaveLength(1);
    expect(highAce[0]?.startVal).toBe(11);
    expect(highAce[0]?.endVal).toBe(14);
    expect(highAce[0]?.isLockedHigh).toBe(true);

    // Non-wrapping K-A-2 MUST be rejected
    const wrap = findValidRunPlacements(
      [card('K', 'SPADES'), card('A', 'SPADES'), card('2', 'SPADES')],
      3
    );
    expect(wrap).toHaveLength(0);
  });

  it('returns multiple placements when wildcard end is ambiguous', () => {
    const cards = [card('4', 'SPADES'), card('5', 'SPADES'), card('9', 'DIAMONDS', 'poh', '9')];
    const placements = findValidRunPlacements(cards, 3);
    const starts = placements.map((p) => p.startVal).sort((a, b) => a - b);
    expect(starts).toEqual([3, 4]);
  });

  it('allows 1 natural card + 2 wildcards for a run', () => {
    const cards = [
      card('6', 'SPADES'),
      card('9', 'HEARTS', 'poh1', '9'),
      card('JOKER', 'JOKER', 'j1', '9'),
    ];
    const placements = findValidRunPlacements(cards, 3);
    expect(placements.map((p) => p.startVal)).toEqual([4, 5, 6]);
  });
});

describe('validator: New Set (Kembar) & Mandatory All-In', () => {
  it('accepts valid 3-card set and 1-natural + 2-wildcards set when All-In is satisfied', () => {
    const c1 = card('6', 'SPADES');
    const w1 = card('9', 'HEARTS', 'p1', '9');
    const w2 = card('JOKER', 'JOKER', 'j1', '9');
    const hand = [c1, w1, w2, card('3', 'CLUBS')];

    const res = validateNewSet([c1, w1, w2], hand);
    expect(res.valid).toBe(true);
    expect(res.setRank).toBe('6');
  });

  it('rejects 100% wildcard set with zero natural cards', () => {
    const w1 = card('9', 'SPADES', '1', '9');
    const w2 = card('9', 'HEARTS', '2', '9');
    const w3 = card('JOKER', 'JOKER', '3', '9');
    const res = validateNewSet([w1, w2, w3], [w1, w2, w3]);
    expect(res.valid).toBe(false);
  });

  it('enforces Mandatory All-In: rejects if player leaves natural card of same rank in hand', () => {
    const f1 = card('4', 'SPADES', '1');
    const f2 = card('4', 'HEARTS', '2');
    const f3 = card('4', 'CLUBS', '3');
    const f4 = card('4', 'DIAMONDS', '4');
    const hand = [f1, f2, f3, f4];

    // Playing only 3 fours while holding a 4th natural four -> REJECT
    expect(validateNewSet([f1, f2, f3], hand).valid).toBe(false);
    // Playing all 4 fours -> ACCEPT
    expect(validateNewSet([f1, f2, f3, f4], hand).valid).toBe(true);
  });

  it('does NOT force wildcards into All-In for a natural rank set', () => {
    const f1 = card('4', 'SPADES', '1');
    const f2 = card('4', 'HEARTS', '2');
    const f3 = card('4', 'CLUBS', '3');
    const poh = card('9', 'DIAMONDS', 'poh', '9');
    const hand = [f1, f2, f3, poh];

    expect(validateNewSet([f1, f2, f3], hand).valid).toBe(true);
  });
});

describe('validator: Lay-Off onto Run (Seri)', () => {
  it('blocks owner Self-Lock until another player lays off', () => {
    const meld = makeRunMeld(
      'SPADES',
      4,
      [card('4', 'SPADES'), card('5', 'SPADES'), card('6', 'SPADES'), card('7', 'SPADES')],
      'p1',
      false
    );
    const eight = card('8', 'SPADES');

    // Owner cannot lay off while untouched
    expect(findValidRunLayOffs([eight], meld, 'p1')).toHaveLength(0);
    // Another player CAN lay off
    expect(findValidRunLayOffs([eight], meld, 'p2')).toHaveLength(1);

    // Once touched by other, owner CAN lay off
    const touchedMeld = { ...meld, isTouchedByOther: true };
    expect(findValidRunLayOffs([eight], touchedMeld, 'p1')).toHaveLength(1);
  });

  it('forbids solo wildcard lay-off onto Run, requires natural tandem card', () => {
    const meld = makeRunMeld(
      'SPADES',
      4,
      [card('4', 'SPADES'), card('5', 'SPADES'), card('6', 'SPADES')],
      'p1',
      true
    );
    const poh = card('9', 'DIAMONDS', 'poh', '9');
    const joker = card('JOKER', 'JOKER', 'j1', '9');

    // Solo wildcard or two wildcards without natural card -> REJECT
    expect(findValidRunLayOffs([poh], meld, 'p2')).toHaveLength(0);
    expect(findValidRunLayOffs([poh, joker], meld, 'p2')).toHaveLength(0);

    // Wildcard + natural tandem MUST extend contiguously on one end: 7♠ + Poh -> ONLY 4-5-6-7-[Poh=8] (NEVER [Poh=3]-4-5-6-7)
    const seven = card('7', 'SPADES');
    const tandem1 = findValidRunLayOffs([seven, poh], meld, 'p2');
    expect(tandem1).toHaveLength(1);
    expect(tandem1[0]?.startVal).toBe(4);
    expect(tandem1[0]?.endVal).toBe(8);

    // Wildcard bridging gap + natural 8♠ -> 4-5-6-[Poh=7]-8
    const eight = card('8', 'SPADES');
    const tandem2 = findValidRunLayOffs([poh, eight], meld, 'p2');
    expect(tandem2).toHaveLength(1);
    expect(tandem2[0]?.endVal).toBe(8);
  });

  it('requires wildcard Run lay-off to stay contiguous on one end (3-4-5-6♣ + 7♣ + Joker -> 3-8♣, never 2-7♣)', () => {
    const clubs36 = makeRunMeld(
      'CLUBS',
      3,
      [card('3', 'CLUBS'), card('4', 'CLUBS'), card('5', 'CLUBS'), card('6', 'CLUBS')],
      'p1',
      true
    );
    const joker = card('JOKER', 'JOKER', 'j1', '9');
    const sevenClubs = card('7', 'CLUBS');
    const twoClubs = card('2', 'CLUBS');

    // 7♣ + Joker onto 3-4-5-6♣ -> ONLY 3-4-5-6-[7]-[Joker=8] (NOT [Joker=2]-3-4-5-6-[7])
    const highExt = findValidRunLayOffs([sevenClubs, joker], clubs36, 'p2');
    expect(highExt).toHaveLength(1);
    expect(highExt[0]?.startVal).toBe(3);
    expect(highExt[0]?.endVal).toBe(8);
    expect(highExt[0]?.slots.map((s) => s.value)).toEqual([3, 4, 5, 6, 7, 8]);

    // 2♣ + Joker onto 3-4-5-6♣ -> ONLY [Joker=A]-[2]-3-4-5-6
    const lowExt = findValidRunLayOffs([twoClubs, joker], clubs36, 'p2');
    expect(lowExt).toHaveLength(1);
    expect(lowExt[0]?.startVal).toBe(1);
    expect(lowExt[0]?.endVal).toBe(6);

    // Splitting 2♣ + 7♣ + Joker across BOTH sides with a wildcard is forbidden
    expect(findValidRunLayOffs([twoClubs, sevenClubs, joker], clubs36, 'p2')).toHaveLength(0);
  });

  it('allows multi-card sequential lay-off onto open end', () => {
    const meld = makeRunMeld(
      'CLUBS',
      2,
      [card('2', 'CLUBS'), card('3', 'CLUBS'), card('4', 'CLUBS'), card('5', 'CLUBS')],
      'p1',
      false
    );
    const res = findValidRunLayOffs([card('6', 'CLUBS'), card('7', 'CLUBS')], meld, 'p2');
    expect(res).toHaveLength(1);
    expect(res[0]?.startVal).toBe(2);
    expect(res[0]?.endVal).toBe(7);
  });

  it('locks High Ace end while still allowing Low extension', () => {
    const meld = makeRunMeld(
      'HEARTS',
      12,
      [card('Q', 'HEARTS'), card('K', 'HEARTS'), card('A', 'HEARTS')],
      'p1',
      true
    );
    expect(meld.isLockedHigh).toBe(true);

    // Cannot wrap to 2 on high end
    expect(findValidRunLayOffs([card('2', 'HEARTS')], meld, 'p2')).toHaveLength(0);
    // Can extend on low end with J♥
    const lowExt = findValidRunLayOffs([card('J', 'HEARTS')], meld, 'p2');
    expect(lowExt).toHaveLength(1);
    expect(lowExt[0]?.startVal).toBe(11);
    expect(lowExt[0]?.endVal).toBe(14);
    expect(lowExt[0]?.isLockedHigh).toBe(true);
  });
});

describe('validator: Lay-Off onto Set (Kembar)', () => {
  it('forbids solo wildcard lay-off onto Set', () => {
    const meld = makeSetMeld('4', [
      card('4', 'SPADES', '1'),
      card('4', 'HEARTS', '2'),
      card('4', 'CLUBS', '3'),
    ]);
    const poh = card('9', 'DIAMONDS', 'poh', '9');
    expect(validateSetLayOff([poh], meld, [poh]).valid).toBe(false);
  });

  it('enforces Mandatory All-In and allows > 4 cards in Set', () => {
    const meld = makeSetMeld('4', [
      card('4', 'SPADES', '1'),
      card('4', 'HEARTS', '2'),
      card('4', 'CLUBS', '3'),
      card('4', 'DIAMONDS', '4'),
    ]);
    const extra4a = card('4', 'SPADES', '5');
    const extra4b = card('4', 'HEARTS', '6');
    const poh = card('9', 'CLUBS', 'poh', '9');
    const hand = [extra4a, extra4b, poh, card('7', 'SPADES')];

    // Playing only one 4 when holding two 4s -> REJECT
    expect(validateSetLayOff([extra4a], meld, hand).valid).toBe(false);
    // Playing both 4s (5th & 6th cards on Set!) -> ACCEPT
    expect(validateSetLayOff([extra4a, extra4b], meld, hand).valid).toBe(true);
    // Playing both 4s + Poh tandem -> ACCEPT
    expect(validateSetLayOff([extra4a, extra4b, poh], meld, hand).valid).toBe(true);
  });
});
