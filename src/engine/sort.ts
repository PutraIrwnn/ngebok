import type { Card, Rank, Suit } from './types';

export type HandSortMode = 'DEALT' | 'SUIT' | 'RANK';

const SUIT_ORDER: Record<Suit, number> = {
  SPADES: 0,
  HEARTS: 1,
  CLUBS: 2,
  DIAMONDS: 3,
  JOKER: 4,
};

const RANK_ORDER: Record<Rank, number> = {
  A: 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  JOKER: 99,
};

export function sortHandCards(cards: readonly Card[], mode: HandSortMode): Card[] {
  if (mode === 'DEALT') {
    return [...cards];
  }

  return [...cards].sort((a, b) => {
    // Keep wildcards grouped neatly on the right so they are always visible at a glance
    if (a.isWildcard !== b.isWildcard) {
      return a.isWildcard ? 1 : -1;
    }

    if (a.isWildcard && b.isWildcard) {
      if (a.rank !== b.rank) return a.rank === 'JOKER' ? 1 : -1;
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || a.id.localeCompare(b.id);
    }

    if (mode === 'SUIT') {
      const sDiff = SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
      if (sDiff !== 0) return sDiff;
      const rDiff = RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
      if (rDiff !== 0) return rDiff;
      return a.id.localeCompare(b.id);
    }

    // RANK mode
    const rDiff = RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
    if (rDiff !== 0) return rDiff;
    const sDiff = SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    if (sDiff !== 0) return sDiff;
    return a.id.localeCompare(b.id);
  });
}

export function getSuitGlyph(suit: Suit): string {
  switch (suit) {
    case 'SPADES':
      return '♠';
    case 'HEARTS':
      return '♥';
    case 'CLUBS':
      return '♣';
    case 'DIAMONDS':
      return '♦';
    case 'JOKER':
      return '★';
  }
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'HEARTS' || suit === 'DIAMONDS';
}
