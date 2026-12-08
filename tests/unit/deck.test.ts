import { describe, it, expect } from 'vitest';
import { createRawDeck, dealRound, tagCardForPoh } from '../../src/engine/deck';
import type { Card } from '../../src/engine/types';

describe('deck & setup', () => {
  it('creates exactly 108 unique cards (2 standard decks + 4 physical Jokers)', () => {
    const deck = createRawDeck();
    expect(deck).toHaveLength(108);

    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(108);

    const jokers = deck.filter((c) => c.rank === 'JOKER');
    expect(jokers).toHaveLength(4);
    expect(jokers.every((j) => j.suit === 'JOKER')).toBe(true);

    const nonJokers = deck.filter((c) => c.rank !== 'JOKER');
    expect(nonJokers).toHaveLength(104);
  });

  it('deals 21 cards to each of 4 players and leaves 24 cards in remainingDeck', () => {
    const dealt = dealRound(() => 0.5);
    expect(dealt.hands).toHaveLength(4);
    for (const hand of dealt.hands) {
      expect(hand).toHaveLength(21);
    }
    expect(dealt.remainingDeck).toHaveLength(24);

    // Ensure no duplicate IDs across all 108 dealt/remaining cards
    const allIds = [
      ...dealt.hands.flat().map((c) => c.id),
      ...dealt.remainingDeck.map((c) => c.id),
    ];
    expect(new Set(allIds).size).toBe(108);
  });

  it('marks Poh rank cards (all suits) and physical Jokers as wildcard with 10 points even for low number Poh', () => {
    const raw2Spades: Card = {
      id: 'd1-SPADES-2',
      suit: 'SPADES',
      rank: '2',
      isWildcard: false,
      pointValue: 2,
    };
    const raw5Hearts: Card = {
      id: 'd1-HEARTS-5',
      suit: 'HEARTS',
      rank: '5',
      isWildcard: false,
      pointValue: 5,
    };
    const rawAceClubs: Card = {
      id: 'd1-CLUBS-A',
      suit: 'CLUBS',
      rank: 'A',
      isWildcard: false,
      pointValue: 10,
    };
    const rawJoker: Card = {
      id: 'joker-1',
      suit: 'JOKER',
      rank: 'JOKER',
      isWildcard: true,
      pointValue: 10,
    };

    const tagged2 = tagCardForPoh(raw2Spades, '2');
    expect(tagged2.isWildcard).toBe(true);
    expect(tagged2.pointValue).toBe(10); // Poh always scores 10 points!

    const tagged5 = tagCardForPoh(raw5Hearts, '2');
    expect(tagged5.isWildcard).toBe(false);
    expect(tagged5.pointValue).toBe(5);

    const taggedAce = tagCardForPoh(rawAceClubs, '2');
    expect(taggedAce.isWildcard).toBe(false);
    expect(taggedAce.pointValue).toBe(10);

    const taggedJoker = tagCardForPoh(rawJoker, '2');
    expect(taggedJoker.isWildcard).toBe(true);
    expect(taggedJoker.pointValue).toBe(10);
  });

  it('skips leading Jokers in remainingDeck when choosing Poh indicator card', () => {
    // Construct a custom deck where positions 84 and 85 are Jokers and 86 is 7 of HEARTS
    const baseDeck = createRawDeck();
    const jokers = baseDeck.filter((c) => c.rank === 'JOKER');
    const sevenHearts = baseDeck.find((c) => c.suit === 'HEARTS' && c.rank === '7')!;
    const others = baseDeck.filter(
      (c) => c.id !== sevenHearts.id && !jokers.some((j) => j.id === c.id)
    );

    // Put 84 non-jokers first, then 2 jokers, then 7H, then remaining
    const riggedDeck: Card[] = [
      ...others.slice(0, 84),
      jokers[0]!,
      jokers[1]!,
      sevenHearts,
      jokers[2]!,
      jokers[3]!,
      ...others.slice(84),
    ];
    expect(riggedDeck).toHaveLength(108);

    const dealt = dealRound(undefined, riggedDeck);
    expect(dealt.pohIndicatorCard.id).toBe(sevenHearts.id);
    expect(dealt.currentPohRank).toBe('7');
    expect(dealt.remainingDeck).toHaveLength(24);

    // All 7s in hands must now be wildcard with 10 points
    const allHandSevens = dealt.hands.flat().filter((c) => c.rank === '7');
    expect(allHandSevens.length).toBeGreaterThan(0);
    for (const c of allHandSevens) {
      expect(c.isWildcard).toBe(true);
      expect(c.pointValue).toBe(10);
    }
  });

  it('disperses suits and ranks naturally and allows 0-wildcard hands without rigging', () => {
    let zeroWildcardHands = 0;
    let multiWildcardHands = 0;

    for (let trial = 0; trial < 250; trial++) {
      const dealt = dealRound();
      for (const hand of dealt.hands) {
        expect(hand).toHaveLength(21);
        const wildCount = hand.filter((c) => c.isWildcard).length;
        if (wildCount === 0) zeroWildcardHands++;
        if (wildCount >= 4) multiWildcardHands++;
      }
    }

    // Pure uniform randomness over 1,000 hands naturally produces both 0-wildcard and >=4-wildcard hands
    expect(zeroWildcardHands).toBeGreaterThan(0);
    expect(multiWildcardHands).toBeGreaterThan(0);
  });

  it('applies custom wildcardPointValue to both Poh cards and Jokers', () => {
    const deck15 = createRawDeck(15);
    const jokers15 = deck15.filter((c) => c.rank === 'JOKER');
    expect(jokers15.every((j) => j.pointValue === 15)).toBe(true);

    const sevenHearts = deck15.find((c) => c.suit === 'HEARTS' && c.rank === '7')!;
    const others = deck15.filter(
      (c) => c.id !== sevenHearts.id && !jokers15.some((j) => j.id === c.id)
    );
    const riggedDeck: Card[] = [
      ...others.slice(0, 84),
      sevenHearts,
      ...jokers15,
      ...others.slice(84),
    ];

    const dealt = dealRound(undefined, riggedDeck, 15);
    const allHandWildcards = dealt.hands.flat().filter((c) => c.isWildcard);
    expect(allHandWildcards.length).toBeGreaterThan(0);
    expect(allHandWildcards.every((c) => c.pointValue === 15)).toBe(true);

    const nonWildFive = dealt.hands.flat().find((c) => c.rank === '5');
    if (nonWildFive) {
      expect(nonWildFive.pointValue).toBe(5);
    }
  });
});
