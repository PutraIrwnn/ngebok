import type {
  Card,
  RunPlacement,
  RunSlot,
  StandardRank,
  StandardSuit,
  TableMeld,
} from './types';

export function rankToRunValues(rank: StandardRank): number[] {
  switch (rank) {
    case 'A':
      return [1, 14];
    case 'J':
      return [11];
    case 'Q':
      return [12];
    case 'K':
      return [13];
    default:
      return [Number(rank)];
  }
}

export function runValueToLabel(value: number): string {
  switch (value) {
    case 1:
    case 14:
      return 'A';
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    default:
      return String(value);
  }
}

/**
 * Assigns natural cards (same suit) and wildcards into a target list of integer slot values.
 * Returns populated slots sorted by value, or null if impossible.
 */
function assignCardsToSlotValues(
  naturals: readonly Card[],
  wildcards: readonly Card[],
  targetValues: readonly number[]
): RunSlot[] | null {
  if (naturals.length + wildcards.length !== targetValues.length) {
    return null;
  }

  const targetSet = new Set(targetValues);
  const occupied = new Map<number, Card>();
  const aces: Card[] = [];

  for (const c of naturals) {
    if (c.rank === 'JOKER') return null;
    if (c.rank === 'A') {
      aces.push(c);
      continue;
    }
    const vals = rankToRunValues(c.rank);
    const val = vals[0]!;
    if (!targetSet.has(val) || occupied.has(val)) {
      return null;
    }
    occupied.set(val, c);
  }

  // Assign natural Aces to 1 and/or 14 if available in targetValues
  if (aces.length > 0) {
    const aceSlots: number[] = [];
    if (targetSet.has(1) && !occupied.has(1)) aceSlots.push(1);
    if (targetSet.has(14) && !occupied.has(14)) aceSlots.push(14);
    if (aces.length > aceSlots.length) {
      return null;
    }
    for (let i = 0; i < aces.length; i++) {
      occupied.set(aceSlots[i]!, aces[i]!);
    }
  }

  // Fill remaining target values with wildcards in ascending order
  let wIdx = 0;
  const result: RunSlot[] = [];
  for (const val of targetValues) {
    const existing = occupied.get(val);
    if (existing) {
      result.push({ value: val, card: existing });
    } else {
      const wild = wildcards[wIdx++];
      if (!wild) return null;
      result.push({ value: val, card: wild });
    }
  }

  if (wIdx !== wildcards.length) {
    return null;
  }

  return result;
}

/**
 * Finds all valid contiguous Run placements for the selected cards.
 * Enforces:
 * - cards.length >= minLength (3 normal, 4 opening)
 * - at least 1 natural card (no 100% wildcard meld)
 * - all natural cards share the same StandardSuit
 * - non-wrapping Ace (1..14 linear range)
 */
export function findValidRunPlacements(
  cards: readonly Card[],
  minLength: 3 | 4 = 3
): RunPlacement[] {
  if (cards.length < minLength || cards.length > 14) {
    return [];
  }

  const naturals = cards.filter((c) => !c.isWildcard);
  const wildcards = cards.filter((c) => c.isWildcard);

  if (naturals.length < 1) {
    return [];
  }

  const firstSuit = naturals[0]!.suit;
  if (firstSuit === 'JOKER') {
    return [];
  }
  const suit: StandardSuit = firstSuit;

  for (const c of naturals) {
    if (c.suit !== suit) {
      return [];
    }
  }

  const placements: RunPlacement[] = [];
  const len = cards.length;

  for (let startVal = 1; startVal <= 14 - len + 1; startVal++) {
    const endVal = startVal + len - 1;
    const targetValues: number[] = [];
    for (let v = startVal; v <= endVal; v++) {
      targetValues.push(v);
    }

    const slots = assignCardsToSlotValues(naturals, wildcards, targetValues);
    if (slots) {
      placements.push({
        suit,
        startVal,
        endVal,
        slots,
        isLockedHigh: endVal === 14,
      });
    }
  }

  return placements;
}

export interface SetValidationResult {
  valid: boolean;
  setRank?: StandardRank;
  reason?: string;
}

/**
 * Validates creating a new Set (Kembar) of >= 3 cards.
 * Enforces:
 * - >= 3 cards
 * - >= 1 natural card (no 100% wildcard meld)
 * - all natural cards share the same rank
 * - Mandatory All-In: ALL natural cards of that rank in playerHand must be included
 */
export function validateNewSet(
  selectedCards: readonly Card[],
  playerHand: readonly Card[]
): SetValidationResult {
  if (selectedCards.length < 3) {
    return { valid: false, reason: 'Kembar minimal 3 kartu.' };
  }

  const naturals = selectedCards.filter((c) => !c.isWildcard);
  if (naturals.length < 1) {
    return { valid: false, reason: 'Kombinasi wajib mengandung minimal 1 kartu asli.' };
  }

  const firstRank = naturals[0]!.rank;
  if (firstRank === 'JOKER') {
    return { valid: false, reason: 'Kombinasi wajib mengandung minimal 1 kartu asli.' };
  }
  const setRank: StandardRank = firstRank;

  for (const c of naturals) {
    if (c.rank !== setRank) {
      return { valid: false, reason: 'Semua kartu asli pada Kembar harus berangka sama.' };
    }
  }

  // Mandatory All-In check for natural cards of setRank in hand
  const selectedIds = new Set(selectedCards.map((c) => c.id));
  const missingNatural = playerHand.find(
    (c) => !c.isWildcard && c.rank === setRank && !selectedIds.has(c.id)
  );
  if (missingNatural) {
    return {
      valid: false,
      reason: `Wajib All-In: semua kartu ${setRank} asli di tangan harus diturunkan sekaligus.`,
    };
  }

  return { valid: true, setRank };
}

/**
 * Finds all valid contiguous extensions when laying off cards onto an existing table Run.
 * Enforces:
 * - Self-Lock: owner cannot lay off until isTouchedByOther === true
 * - No solo wildcard lay-off: >= 1 natural card required
 * - Same suit as the Run
 * - High Ace lock (cannot exceed 14) & Low Ace floor (cannot go below 1)
 * - Existing runSlots stay permanently fixed at their values
 */
export function findValidRunLayOffs(
  cardsToAdd: readonly Card[],
  meld: TableMeld,
  playerId: string
): RunPlacement[] {
  if (meld.type !== 'RUN' || !meld.suit || !meld.runSlots || meld.runSlots.length === 0) {
    return [];
  }

  // Self-Lock enforcement
  if (meld.ownerId === playerId && !meld.isTouchedByOther) {
    return [];
  }

  if (cardsToAdd.length < 1) {
    return [];
  }

  const naturals = cardsToAdd.filter((c) => !c.isWildcard);
  const wildcards = cardsToAdd.filter((c) => c.isWildcard);

  // User rule: Cannot lay off wildcard(s) alone; must include at least 1 natural tandem card
  if (naturals.length < 1) {
    return [];
  }

  const suit = meld.suit;
  for (const c of naturals) {
    if (c.suit !== suit) {
      return [];
    }
  }

  const oldSlots = meld.runSlots;
  const oldStart = oldSlots[0]!.value;
  const oldEnd = oldSlots[oldSlots.length - 1]!.value;
  const totalLen = oldSlots.length + cardsToAdd.length;

  if (totalLen > 14) {
    return [];
  }

  const placements: RunPlacement[] = [];
  const minNewStart = Math.max(1, oldStart - cardsToAdd.length);

  for (let newStart = minNewStart; newStart <= oldStart; newStart++) {
    const newEnd = newStart + totalLen - 1;
    if (newEnd < oldEnd || newEnd > 14) {
      continue;
    }

    // If High Ace was already locked, oldEnd === 14 so newEnd cannot exceed 14 anyway,
    // explicitly guard for clarity:
    if (meld.isLockedHigh && newEnd > oldEnd) {
      continue;
    }

    // Any lay-off containing Poh/Joker MUST extend one contiguous side (runtut),
    // never splitting wildcards/cards onto opposite ends (e.g. [Joker=2]-3-4-5-6-[7] is invalid; must be 3-4-5-6-[7]-[Joker=8]).
    if (wildcards.length > 0 && newStart < oldStart && newEnd > oldEnd) {
      continue;
    }

    const newTargetValues: number[] = [];
    for (let v = newStart; v < oldStart; v++) {
      newTargetValues.push(v);
    }
    for (let v = oldEnd + 1; v <= newEnd; v++) {
      newTargetValues.push(v);
    }

    const assignedNewSlots = assignCardsToSlotValues(naturals, wildcards, newTargetValues);
    if (!assignedNewSlots) {
      continue;
    }

    const mergedSlots = [...assignedNewSlots, ...oldSlots].sort((a, b) => a.value - b.value);
    placements.push({
      suit,
      startVal: newStart,
      endVal: newEnd,
      slots: mergedSlots,
      isLockedHigh: newEnd === 14,
    });
  }

  return placements;
}

/**
 * Validates laying off cards onto an existing table Set (Kembar).
 * Enforces:
 * - >= 1 natural card (no solo wildcard lay-off)
 * - all natural cards match meld.setRank
 * - Mandatory All-In: all natural cards of meld.setRank in playerHand must be included
 * - No maximum card limit on the Set
 */
export function validateSetLayOff(
  cardsToAdd: readonly Card[],
  meld: TableMeld,
  playerHand: readonly Card[]
): SetValidationResult {
  if (meld.type !== 'SET' || !meld.setRank) {
    return { valid: false, reason: 'Target bukan tumpukan Kembar.' };
  }

  if (cardsToAdd.length < 1) {
    return { valid: false, reason: 'Pilih minimal 1 kartu untuk ditempel.' };
  }

  const naturals = cardsToAdd.filter((c) => !c.isWildcard);
  if (naturals.length < 1) {
    return {
      valid: false,
      reason: 'Tidak boleh menempel Poh/Joker sendirian; wajib ada tandem kartu asli.',
    };
  }

  const targetRank = meld.setRank;
  for (const c of naturals) {
    if (c.rank !== targetRank) {
      return {
        valid: false,
        reason: `Hanya kartu angka ${targetRank} yang bisa ditempel ke Kembar ini.`,
      };
    }
  }

  // Mandatory All-In check
  const selectedIds = new Set(cardsToAdd.map((c) => c.id));
  const missingNatural = playerHand.find(
    (c) => !c.isWildcard && c.rank === targetRank && !selectedIds.has(c.id)
  );
  if (missingNatural) {
    return {
      valid: false,
      reason: `Wajib All-In: semua kartu ${targetRank} asli di tangan harus ditempel sekaligus.`,
    };
  }

  return { valid: true, setRank: targetRank };
}
