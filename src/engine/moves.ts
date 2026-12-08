import { STANDARD_SUITS } from './deck';
import type { Card, StandardRank, StandardSuit, TableMeld, TurnAction } from './types';
import { rankToRunValues } from './validator';

export interface RunCandidate {
  suit: StandardSuit;
  startVal: number;
  endVal: number;
  cardIds: string[];
  cards: Card[];
  wildcardsUsed: number;
}

/**
 * Generates valid contiguous Run candidates of length >= minLength from a hand.
 * Always includes >= 1 natural card and never reuses the same physical Ace at both 1 and 14.
 */
export function findRunCandidates(
  hand: readonly Card[],
  minLength: 3 | 4 = 3
): RunCandidate[] {
  const wildcards = hand.filter((c) => c.isWildcard);
  const candidates: RunCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const suit of STANDARD_SUITS) {
    const suitNaturals = hand.filter((c) => !c.isWildcard && c.suit === suit);
    if (suitNaturals.length === 0) continue;

    // Group natural cards by non-Ace value, plus separate Aces array
    const byVal = new Map<number, Card>();
    const aces: Card[] = [];
    for (const c of suitNaturals) {
      if (c.rank === 'JOKER') continue;
      if (c.rank === 'A') {
        aces.push(c);
      } else {
        const val = rankToRunValues(c.rank)[0]!;
        if (!byVal.has(val)) {
          byVal.set(val, c);
        }
      }
    }

    for (let startVal = 1; startVal <= 14 - minLength + 1; startVal++) {
      for (let endVal = startVal + minLength - 1; endVal <= 14; endVal++) {
        const spanLen = endVal - startVal + 1;
        const usedNaturals: Card[] = [];
        let acesUsed = 0;

        for (let v = startVal; v <= endVal; v++) {
          if (v === 1 || v === 14) {
            if (acesUsed < aces.length) {
              usedNaturals.push(aces[acesUsed++]!);
            }
          } else {
            const nat = byVal.get(v);
            if (nat) usedNaturals.push(nat);
          }
        }

        if (usedNaturals.length < 1) continue;

        const neededWilds = spanLen - usedNaturals.length;
        if (neededWilds > wildcards.length) continue;

        const chosenWilds = wildcards.slice(0, neededWilds);
        const cards = [...usedNaturals, ...chosenWilds];
        const key = `${suit}:${startVal}-${endVal}:${cards
          .map((c) => c.id)
          .sort()
          .join(',')}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        candidates.push({
          suit,
          startVal,
          endVal,
          cardIds: cards.map((c) => c.id),
          cards,
          wildcardsUsed: neededWilds,
        });
      }
    }
  }

  return candidates;
}

export function findOpeningRunCandidates(hand: readonly Card[]): RunCandidate[] {
  return findRunCandidates(hand, 4);
}

export function canPlayerOpen(hand: readonly Card[]): boolean {
  return findOpeningRunCandidates(hand).length > 0;
}

/**
 * Exact legal-play check used to gate Action C (Buang Kartu Mati).
 * Returns true if the player has ANY legal Action A (new Run/Set) or Action B (Lay-Off).
 */
export function hasAnyLegalPlay(
  hand: readonly Card[],
  tableMelds: readonly TableMeld[],
  playerId: string
): boolean {
  if (hand.length === 0) return false;

  const naturals = hand.filter((c) => !c.isWildcard);
  const wildcards = hand.filter((c) => c.isWildcard);
  const wildCount = wildcards.length;

  // 1. Check Action A — New Set (>= 3 cards, >= 1 natural, All-In satisfied automatically by taking all naturals of rank)
  const countByRank = new Map<StandardRank, number>();
  for (const c of naturals) {
    if (c.rank === 'JOKER') continue;
    countByRank.set(c.rank, (countByRank.get(c.rank) ?? 0) + 1);
  }
  for (const count of countByRank.values()) {
    if (count + wildCount >= 3) {
      return true;
    }
  }

  // 2. Check Action A — New Run (>= 3 cards, >= 1 natural)
  if (findRunCandidates(hand, 3).length > 0) {
    return true;
  }

  // 3. Check Action B — Lay-Off onto any existing table meld
  for (const meld of tableMelds) {
    if (meld.type === 'SET' && meld.setRank) {
      // Requires >= 1 natural card of meld.setRank (and All-In takes all of them)
      if ((countByRank.get(meld.setRank) ?? 0) >= 1) {
        return true;
      }
    } else if (meld.type === 'RUN' && meld.suit && meld.runSlots && meld.runSlots.length > 0) {
      // Respect Self-Lock
      if (meld.ownerId === playerId && !meld.isTouchedByOther) {
        continue;
      }
      const oldStart = meld.runSlots[0]!.value;
      const oldEnd = meld.runSlots[meld.runSlots.length - 1]!.value;

      // Exact check: any natural card of meld.suit with value v < oldStart (gap <= wildCount)
      // OR v > oldEnd when !meld.isLockedHigh (gap <= wildCount)
      for (const c of naturals) {
        if (c.suit !== meld.suit || c.rank === 'JOKER') continue;
        const vals = rankToRunValues(c.rank);
        for (const v of vals) {
          if (v < oldStart && oldStart - v - 1 <= wildCount) {
            return true;
          }
          if (!meld.isLockedHigh && v > oldEnd && v - oldEnd - 1 <= wildCount) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

/**
 * Enumerates legal Action A and Action B moves for Bot AI decision-making and move hints.
 */
export function enumerateLegalPlays(
  hand: readonly Card[],
  tableMelds: readonly TableMeld[],
  playerId: string
): TurnAction[] {
  const actions: TurnAction[] = [];
  const naturals = hand.filter((c) => !c.isWildcard);
  const wildcards = hand.filter((c) => c.isWildcard);

  // 1. Action A — New Sets (All-In naturals of rank + 0..needed wildcards, and also full-hand emptying combo)
  const byRank = new Map<StandardRank, Card[]>();
  for (const c of naturals) {
    if (c.rank === 'JOKER') continue;
    const list = byRank.get(c.rank) ?? [];
    list.push(c);
    byRank.set(c.rank, list);
  }

  for (const [, rankCards] of byRank) {
    const minWilds = Math.max(0, 3 - rankCards.length);
    if (minWilds <= wildcards.length) {
      // Minimal wildcard usage
      actions.push({
        type: 'NEW_SET',
        cardIds: [...rankCards, ...wildcards.slice(0, minWilds)].map((c) => c.id),
      });
      // Also consider dumping ALL wildcards if it empties the hand immediately!
      if (
        rankCards.length + wildcards.length === hand.length &&
        wildcards.length > minWilds
      ) {
        actions.push({
          type: 'NEW_SET',
          cardIds: [...rankCards, ...wildcards].map((c) => c.id),
        });
      }
    }
  }

  // 2. Action A — New Runs (>= 3 cards)
  const runCandidates = findRunCandidates(hand, 3);
  for (const rc of runCandidates) {
    actions.push({
      type: 'NEW_RUN',
      cardIds: rc.cardIds,
      startVal: rc.startVal,
    });
  }

  // 3. Action B — Lay-Off onto Sets
  for (const meld of tableMelds) {
    if (meld.type === 'SET' && meld.setRank) {
      const matchingNaturals = byRank.get(meld.setRank);
      if (matchingNaturals && matchingNaturals.length > 0) {
        // Pure All-In natural lay-off
        actions.push({
          type: 'LAY_OFF_SET',
          meldId: meld.id,
          cardIds: matchingNaturals.map((c) => c.id),
        });
        // Tandem with all wildcards if that wins the round immediately!
        if (
          wildcards.length > 0 &&
          matchingNaturals.length + wildcards.length === hand.length
        ) {
          actions.push({
            type: 'LAY_OFF_SET',
            meldId: meld.id,
            cardIds: [...matchingNaturals, ...wildcards].map((c) => c.id),
          });
        }
      }
    }
  }

  // 4. Action B — Lay-Off onto Runs
  for (const meld of tableMelds) {
    if (meld.type !== 'RUN' || !meld.suit || !meld.runSlots || meld.runSlots.length === 0) {
      continue;
    }
    if (meld.ownerId === playerId && !meld.isTouchedByOther) {
      continue;
    }

    const oldStart = meld.runSlots[0]!.value;
    const oldEnd = meld.runSlots[meld.runSlots.length - 1]!.value;

    const suitNaturals = naturals.filter((c) => c.suit === meld.suit);
    if (suitNaturals.length === 0) continue;

    const byVal = new Map<number, Card>();
    const aces: Card[] = [];
    for (const c of suitNaturals) {
      if (c.rank === 'JOKER') continue;
      if (c.rank === 'A') {
        aces.push(c);
      } else {
        const val = rankToRunValues(c.rank)[0]!;
        if (!byVal.has(val)) byVal.set(val, c);
      }
    }

    // Explore valid low-side, high-side, or both-side contiguous extensions
    for (let newStart = 1; newStart <= oldStart; newStart++) {
      for (let newEnd = oldEnd; newEnd <= 14; newEnd++) {
        if (newStart === oldStart && newEnd === oldEnd) continue;
        if (meld.isLockedHigh && newEnd > oldEnd) continue;

        const usedNaturals: Card[] = [];
        let acesUsed = 0;
        let neededWilds = 0;

        const extSlots: number[] = [];
        for (let v = newStart; v < oldStart; v++) extSlots.push(v);
        for (let v = oldEnd + 1; v <= newEnd; v++) extSlots.push(v);

        for (const v of extSlots) {
          if (v === 1 || v === 14) {
            if (acesUsed < aces.length) {
              usedNaturals.push(aces[acesUsed++]!);
            } else {
              neededWilds++;
            }
          } else {
            const nat = byVal.get(v);
            if (nat) {
              usedNaturals.push(nat);
            } else {
              neededWilds++;
            }
          }
        }

        // User rule: Must include >= 1 natural card!
        if (usedNaturals.length < 1) continue;
        if (neededWilds > wildcards.length) continue;
        // User rule: Wildcard Run lay-offs (Poh/Joker) must extend strictly one contiguous side (runtut).
        if (neededWilds > 0 && newStart < oldStart && newEnd > oldEnd) continue;

        const chosenCards = [...usedNaturals, ...wildcards.slice(0, neededWilds)];
        actions.push({
          type: 'LAY_OFF_RUN',
          meldId: meld.id,
          cardIds: chosenCards.map((c) => c.id),
          startVal: newStart,
        });
      }
    }
  }

  return actions;
}
