import type { Card, StandardRank, StandardSuit } from './types';

export const STANDARD_SUITS: readonly StandardSuit[] = [
  'SPADES',
  'HEARTS',
  'CLUBS',
  'DIAMONDS',
];

export const STANDARD_RANKS: readonly StandardRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

export function basePointValue(rank: Card['rank']): number {
  if (rank === 'A' || rank === 'J' || rank === 'Q' || rank === 'K' || rank === 'JOKER') {
    return 10;
  }
  return Number(rank);
}

export function tagCardForPoh(
  card: Card,
  pohRank: StandardRank,
  wildcardPointValue = 10
): Card {
  const isWildcard = card.rank === 'JOKER' || card.rank === pohRank;
  return {
    ...card,
    isWildcard,
    pointValue: isWildcard ? wildcardPointValue : basePointValue(card.rank),
  };
}

export function createRawDeck(wildcardPointValue = 10): Card[] {
  const cards: Card[] = [];

  for (let deckCopy = 1; deckCopy <= 2; deckCopy++) {
    for (const suit of STANDARD_SUITS) {
      for (const rank of STANDARD_RANKS) {
        cards.push({
          id: `d${deckCopy}-${suit}-${rank}`,
          suit,
          rank,
          isWildcard: false,
          pointValue: basePointValue(rank),
        });
      }
    }
  }

  for (let j = 1; j <= 4; j++) {
    cards.push({
      id: `joker-${j}`,
      suit: 'JOKER',
      rank: 'JOKER',
      isWildcard: true,
      pointValue: wildcardPointValue,
    });
  }

  return cards;
}

function unbiasedRandomInt(maxExclusive: number, rng?: () => number): number {
  if (rng) {
    return Math.floor(rng() * maxExclusive);
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    // Rejection sampling eliminates modulo bias for exact uniform permutations
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    while (true) {
      globalThis.crypto.getRandomValues(buf);
      const val = buf[0]!;
      if (val < limit) {
        return val % maxExclusive;
      }
    }
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function shuffleCards(cards: readonly Card[], rng?: () => number): Card[] {
  let arr = [...cards];
  const passes = rng ? 1 : 4;

  for (let pass = 0; pass < passes; pass++) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = unbiasedRandomInt(i + 1, rng);
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }

    // Add natural deck cut between passes when using default cryptographic RNG
    if (!rng && arr.length > 24) {
      const cutPoint = 12 + unbiasedRandomInt(arr.length - 24, rng);
      arr = [...arr.slice(cutPoint), ...arr.slice(0, cutPoint)];
    }
  }

  return arr;
}

export interface DealtRound {
  hands: [Card[], Card[], Card[], Card[]];
  remainingDeck: Card[];
  pohIndicatorCard: Card;
  currentPohRank: StandardRank;
}

export function dealRound(
  rng?: () => number,
  overrideOrderedDeck?: readonly Card[],
  wildcardPointValue = 10
): DealtRound {
  const deck = overrideOrderedDeck
    ? [...overrideOrderedDeck]
    : shuffleCards(createRawDeck(wildcardPointValue), rng);

  if (deck.length !== 108) {
    throw new Error(`Expected 108 cards in Ngebok deck, got ${deck.length}`);
  }

  // Round-robin clockwise dealing (1 card per player × 21 rounds = 84 cards)
  const rawHands: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  for (let i = 0; i < 84; i++) {
    rawHands[i % 4]!.push(deck[i]!);
  }

  const rawRemaining = deck.slice(84, 108);

  // Skip leading physical Jokers to pick the first non-Joker card as Poh indicator
  const pohRaw = rawRemaining.find((c) => c.rank !== 'JOKER');
  if (!pohRaw || pohRaw.rank === 'JOKER') {
    throw new Error('Could not find a non-Joker Poh indicator in remaining deck');
  }

  const currentPohRank: StandardRank = pohRaw.rank;
  const tag = (c: Card) => tagCardForPoh(c, currentPohRank, wildcardPointValue);

  const hands: [Card[], Card[], Card[], Card[]] = [
    rawHands[0].map(tag),
    rawHands[1].map(tag),
    rawHands[2].map(tag),
    rawHands[3].map(tag),
  ];

  const remainingDeck = rawRemaining.map(tag);
  const pohIndicatorCard = tag(pohRaw);

  return {
    hands,
    remainingDeck,
    pohIndicatorCard,
    currentPohRank,
  };
}
