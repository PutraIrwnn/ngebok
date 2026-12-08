import { dealRound } from './deck';
import {
  BOT_PERSONAS,
  STANDARD_BOT_IDS,
  pickRandomExtremeTrio,
} from './botPersonalities';
import { canPlayerOpen, hasAnyLegalPlay } from './moves';
import { calculateRoundScoring } from './scoring';
import type {
  ActionLogEntry,
  BotPersonaId,
  Card,
  ExtremeRoundHighlight,
  ExtremeTableEvent,
  GameState,
  PlayerState,
  RoundSummary,
  RunPlacement,
  SoloDifficulty,
  TableMeld,
  TurnAction,
} from './types';
import {
  findValidRunLayOffs,
  findValidRunPlacements,
  runValueToLabel,
  validateNewSet,
  validateSetLayOff,
} from './validator';

export interface CreateMatchOptions {
  targetScore?: 100 | 150 | 200;
  wildcardPointValue?: number;
  soloDifficulty?: SoloDifficulty;
  botPersonas?: [BotPersonaId, BotPersonaId, BotPersonaId];
  dealerIndex?: number;
  rng?: () => number;
  overrideDeck?: readonly Card[];
  playerNames?: [string, string, string, string];
}

export function normalizeWildcardPoints(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 10;
  return Math.max(1, Math.min(100, Math.round(raw)));
}

const DEFAULT_NAMES: [string, string, string, string] = [
  'Kamu',
  'Bot Budi',
  'Bot Sari',
  'Bot Raka',
];

function makeLog(
  stateLogsLength: number,
  playerId: string,
  playerName: string,
  message: string,
  type: ActionLogEntry['type']
): ActionLogEntry {
  return {
    id: `log-${stateLogsLength + 1}-${playerId}-${type}`,
    playerId,
    playerName,
    message,
    type,
  };
}

function appendLog(
  logs: readonly ActionLogEntry[],
  entry: ActionLogEntry
): ActionLogEntry[] {
  const next = [...logs, entry];
  return next.length > 60 ? next.slice(next.length - 60) : next;
}

function suitSymbol(suit: Card['suit']): string {
  switch (suit) {
    case 'SPADES':
      return '♠';
    case 'HEARTS':
      return '♥';
    case 'CLUBS':
      return '♣';
    case 'DIAMONDS':
      return '♦';
    default:
      return '★';
  }
}

function formatRunRange(placement: RunPlacement): string {
  return `${runValueToLabel(placement.startVal)}–${runValueToLabel(placement.endVal)}${suitSymbol(
    placement.suit
  )}`;
}

function selectCardsFromHand(hand: readonly Card[], cardIds: readonly string[]): Card[] {
  const uniqueIds = new Set(cardIds);
  if (uniqueIds.size !== cardIds.length) {
    throw new Error('Kartu duplikat dipilih dalam satu aksi.');
  }
  const byId = new Map(hand.map((c) => [c.id, c]));
  const selected: Card[] = [];
  for (const id of cardIds) {
    const card = byId.get(id);
    if (!card) {
      throw new Error(`Kartu ${id} tidak ada di tangan pemain.`);
    }
    selected.push(card);
  }
  return selected;
}

function findNextPlayableIndex(players: readonly PlayerState[], fromIndex: number): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIndex + offset) % n;
    const p = players[idx]!;
    if (!p.isBute && p.hand.length > 0) {
      return idx;
    }
  }
  return -1;
}

function findFirstActiveFromDealer(players: readonly PlayerState[], dealerIndex: number): number {
  const n = players.length;
  for (let offset = 0; offset < n; offset++) {
    const idx = (dealerIndex + offset) % n;
    const p = players[idx]!;
    if (!p.isBute && p.hand.length > 0) {
      return idx;
    }
  }
  return -1;
}

export function createMatch(options: CreateMatchOptions = {}): GameState {
  const targetScore = options.targetScore ?? 150;
  const wildcardPointValue = normalizeWildcardPoints(options.wildcardPointValue);
  const soloDifficulty: SoloDifficulty = options.soloDifficulty ?? 'MEDIUM';
  const botPersonas: [BotPersonaId, BotPersonaId, BotPersonaId] =
    options.botPersonas ??
    (soloDifficulty === 'EXTREME' ? pickRandomExtremeTrio(options.rng) : [...STANDARD_BOT_IDS]);
  const dealerIndex = options.dealerIndex ?? 0;
  const names: [string, string, string, string] = options.playerNames ?? [
    DEFAULT_NAMES[0],
    BOT_PERSONAS[botPersonas[0]].seatName,
    BOT_PERSONAS[botPersonas[1]].seatName,
    BOT_PERSONAS[botPersonas[2]].seatName,
  ];
  const dealt = dealRound(options.rng, options.overrideDeck, wildcardPointValue);

  const players: PlayerState[] = names.map((name, idx) => ({
    id: `p${idx + 1}`,
    name,
    isBot: idx !== 0,
    botPersonaId: idx === 0 ? undefined : botPersonas[idx - 1],
    hazriCheatUsedThisRound: false,
    hand: dealt.hands[idx]!,
    deadCards: [],
    isBute: false,
    hasOpened: false,
    finishedViaDiscard: false,
    totalScore: 0,
    hasReachedTargetLimit: false,
  }));

  const dealer = players[dealerIndex]!;
  const modeNote =
    soloDifficulty === 'EXTREME'
      ? ' • Mode EXTREME (Squad Khusus)'
      : soloDifficulty !== 'MEDIUM'
        ? ` • Mode ${soloDifficulty}`
        : '';
  const initialLog = makeLog(
    0,
    dealer.id,
    dealer.name,
    `Ronde 1 dimulai${modeNote}. Pengocok: ${dealer.name}. Poh: ${dealt.currentPohRank} (Poh/Joker = ${wildcardPointValue} poin).`,
    'info'
  );

  return {
    roundNumber: 1,
    phase: 'OPENING',
    targetScore,
    wildcardPointValue,
    soloDifficulty,
    players,
    dealerIndex,
    fixedDealerId: null,
    firstTurnPlayerId: null,
    currentTurnIndex: dealerIndex,
    openingResolvedCount: 0,
    pohIndicatorCard: dealt.pohIndicatorCard,
    currentPohRank: dealt.currentPohRank,
    remainingDeck: dealt.remainingDeck,
    tableMelds: [],
    consecutiveBuntuIds: [],
    redealCount: 0,
    moveCount: 0,
    lastRoundSummary: null,
    lastExtremeEvent: null,
    roundHistory: [],
    logs: [initialLog],
  };
}

function enrichExtremeRoundOutcome(params: {
  state: GameState;
  summary: RoundSummary;
  players: readonly PlayerState[];
  logs: ActionLogEntry[];
}): {
  summary: RoundSummary;
  logs: ActionLogEntry[];
  extremeEvent: ExtremeTableEvent | null;
} {
  let nextLogs = params.logs;
  const highlights: ExtremeRoundHighlight[] = [];
  let extremeEvent: ExtremeTableEvent | null = null;

  if (params.state.soloDifficulty === 'EXTREME') {
    for (const p of params.players) {
      if (p.hazriCheatUsedThisRound) {
        highlights.push({
          playerId: p.id,
          playerName: p.name,
          personaId: 'hazri',
          title: 'Trik Curang Hazri: Joker Ke-5 🃏',
          detail: 'Tiba-tiba ada Joker ke-5 di kartu permainan padahal normalnya cuma 4!',
        });
      }
      if (p.botPersonaId === 'ikwan' && params.summary.winnerId === p.id) {
        const msg = `Hueeeek!! Habis buang kartu terakhir, ${p.name} mendadak mual & MUNTAH di pinggir meja kebanyakan minum Americano!`;
        highlights.push({
          playerId: p.id,
          playerName: p.name,
          personaId: 'ikwan',
          title: 'Pasif Ikwan: Overdosis Americano ☕🤢',
          detail: 'Pendiam tapi tau-tau kartu habis, lalu muntah kebanyakan minum Americano!',
        });
        nextLogs = appendLog(
          nextLogs,
          makeLog(nextLogs.length, p.id, p.name, `🤢☕ ${msg}`, 'win')
        );
        extremeEvent = {
          id: `ext-ikwan-puke-r${params.state.roundNumber}-${params.state.moveCount}`,
          personaId: 'ikwan',
          playerId: p.id,
          playerName: p.name,
          badge: 'PASIF IKWAN • AMERICANO',
          emoji: '🤢☕',
          message: msg,
        };
      }
    }
  }

  return {
    summary:
      highlights.length > 0
        ? { ...params.summary, extremeHighlights: highlights }
        : params.summary,
    logs: nextLogs,
    extremeEvent,
  };
}

function maybeTriggerHazriFifthJoker(params: {
  state: GameState;
  players: PlayerState[];
  playerId: string;
  actionType: TurnAction['type'];
  logs: ActionLogEntry[];
}): {
  players: PlayerState[];
  logs: ActionLogEntry[];
  extremeEvent: ExtremeTableEvent | null;
} {
  if (params.state.soloDifficulty !== 'EXTREME') {
    return { players: params.players, logs: params.logs, extremeEvent: null };
  }
  const actor = params.players.find((p) => p.id === params.playerId);
  if (!actor || actor.botPersonaId !== 'hazri' || actor.hazriCheatUsedThisRound) {
    return { players: params.players, logs: params.logs, extremeEvent: null };
  }
  if (actor.hand.length < 1) {
    return { players: params.players, logs: params.logs, extremeEvent: null };
  }
  if (params.actionType !== 'DISCARD_DEAD' && params.state.moveCount < 4) {
    return { players: params.players, logs: params.logs, extremeEvent: null };
  }

  const fifthJoker: Card = {
    id: `joker-5-hazri-r${params.state.roundNumber}`,
    suit: 'JOKER',
    rank: 'JOKER',
    isWildcard: true,
    pointValue: params.state.wildcardPointValue,
  };

  // Replace 1 non-wildcard card in Hazri's hand with the sneaky 5th Joker (or add if all are wild)
  const swapIdx = actor.hand.findIndex((c) => !c.isWildcard);
  const nextHand =
    swapIdx >= 0
      ? actor.hand.map((c, idx) => (idx === swapIdx ? fifthJoker : c))
      : [...actor.hand, fifthJoker];

  const nextPlayers = params.players.map((p) =>
    p.id === actor.id
      ? { ...p, hand: nextHand, hazriCheatUsedThisRound: true }
      : p
  );

  const cheatMsg = `Lho kok total Joker di kartu tiba-tiba jadi 5?! ${actor.name} diam-diam nyelipin Joker ke-5 dari kantong!`;
  const nextLogs = appendLog(
    params.logs,
    makeLog(params.logs.length, actor.id, actor.name, `🃏😏 [Trik Curang] ${cheatMsg}`, 'info')
  );

  return {
    players: nextPlayers,
    logs: nextLogs,
    extremeEvent: {
      id: `ext-hazri-joker5-r${params.state.roundNumber}-${params.state.moveCount}`,
      personaId: 'hazri',
      playerId: actor.id,
      playerName: actor.name,
      badge: 'TRIK CURANG HAZRI',
      emoji: '🃏😏',
      message: cheatMsg,
    },
  };
}

function finalizeOpeningIfComplete(
  state: GameState,
  rng: () => number = Math.random
): GameState {
  if (state.openingResolvedCount < state.players.length) {
    return state;
  }

  const activePlayers = state.players.filter((p) => !p.isBute);

  // Edge Case 1: All 4 players are Bute -> automatic redeal without penalty
  if (activePlayers.length === 0) {
    const dealt = dealRound(rng, undefined, state.wildcardPointValue);
    const resetPlayers: PlayerState[] = state.players.map((p, idx) => ({
      ...p,
      hand: dealt.hands[idx]!,
      deadCards: [],
      isBute: false,
      hasOpened: false,
      finishedViaDiscard: false,
      hazriCheatUsedThisRound: false,
    }));

    const dealer = resetPlayers[state.dealerIndex]!;
    const log = makeLog(
      state.logs.length,
      dealer.id,
      'Sistem',
      `Semua pemain Bute! Kocok ulang otomatis tanpa penalti. Poh baru: ${dealt.currentPohRank}.`,
      'redeal'
    );

    return {
      ...state,
      phase: 'OPENING',
      players: resetPlayers,
      currentTurnIndex: state.dealerIndex,
      openingResolvedCount: 0,
      pohIndicatorCard: dealt.pohIndicatorCard,
      currentPohRank: dealt.currentPohRank,
      remainingDeck: dealt.remainingDeck,
      tableMelds: [],
      consecutiveBuntuIds: [],
      redealCount: state.redealCount + 1,
      moveCount: state.moveCount + 1,
      lastExtremeEvent: null,
      logs: appendLog(state.logs, log),
    };
  }

  // Edge Case 2: 3 players Bute, 1 survivor -> sole survivor wins round (-50) immediately
  if (activePlayers.length === 1) {
    const survivor = activePlayers[0]!;
    const scoring = calculateRoundScoring({
      roundNumber: state.roundNumber,
      players: state.players,
      winnerId: survivor.id,
      wonByAllOthersBute: true,
      currentDealerIndex: state.dealerIndex,
      fixedDealerId: state.fixedDealerId,
      targetScore: state.targetScore,
    });

    const rawLog = makeLog(
      state.logs.length,
      survivor.id,
      survivor.name,
      `3 pemain lain Bute! ${survivor.name} otomatis menang ronde (-50 poin).`,
      'win'
    );
    const enriched = enrichExtremeRoundOutcome({
      state,
      summary: scoring.summary,
      players: scoring.updatedPlayers,
      logs: appendLog(state.logs, rawLog),
    });

    return {
      ...state,
      phase: 'ROUND_OVER',
      players: scoring.updatedPlayers,
      fixedDealerId: scoring.fixedDealerId,
      lastRoundSummary: enriched.summary,
      lastExtremeEvent: enriched.extremeEvent,
      roundHistory: [...state.roundHistory, enriched.summary],
      logs: enriched.logs,
    };
  }

  // Normal case (2..4 active players) -> Round 1 starts from Dealer; Round 2+ starts from previous round's lowest scorer (clockwise fallback if Bute)
  const preferredStartIndex = state.firstTurnPlayerId
    ? state.players.findIndex((p) => p.id === state.firstTurnPlayerId)
    : -1;
  const anchorIndex = preferredStartIndex >= 0 ? preferredStartIndex : state.dealerIndex;
  const firstTurnIndex = findFirstActiveFromDealer(state.players, anchorIndex);
  const firstPlayer = state.players[firstTurnIndex]!;
  const log = makeLog(
    state.logs.length,
    firstPlayer.id,
    firstPlayer.name,
    `Fase pembukaan selesai (${activePlayers.length} pemain aktif). Giliran pertama: ${firstPlayer.name}.`,
    'info'
  );

  return {
    ...state,
    phase: 'PLAYING',
    currentTurnIndex: firstTurnIndex,
    logs: appendLog(state.logs, log),
  };
}

function findNextUnresolvedOpeningIndex(
  players: readonly PlayerState[],
  fromIndex: number
): number {
  const n = players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIndex + offset) % n;
    const p = players[idx]!;
    if (!p.hasOpened && !p.isBute) {
      return idx;
    }
  }
  return fromIndex;
}

export function submitOpeningRun(
  state: GameState,
  playerId: string,
  cardIds: readonly string[],
  startVal?: number,
  rng: () => number = Math.random
): GameState {
  if (state.phase !== 'OPENING') {
    throw new Error('Fase pembukaan sudah selesai.');
  }

  const playerIdx = state.players.findIndex((p) => p.id === playerId);
  if (playerIdx === -1) {
    throw new Error(`Pemain ${playerId} tidak ditemukan.`);
  }
  const targetPlayer = state.players[playerIdx]!;
  if (targetPlayer.hasOpened || targetPlayer.isBute) {
    throw new Error(`${targetPlayer.name} sudah menyelesaikan fase pembukaan.`);
  }

  const selectedCards = selectCardsFromHand(targetPlayer.hand, cardIds);
  const placements = findValidRunPlacements(selectedCards, 4);
  if (placements.length === 0) {
    throw new Error(
      'Seri pembuka tidak sah: wajib minimal 4 kartu sekembang berurutan dengan minimal 1 kartu asli.'
    );
  }

  const chosen =
    startVal !== undefined
      ? placements.find((p) => p.startVal === startVal)
      : placements[0];
  if (!chosen) {
    throw new Error(`Posisi awal seri (${startVal}) tidak valid untuk kartu yang dipilih.`);
  }

  const selectedSet = new Set(cardIds);
  const nextHand = targetPlayer.hand.filter((c) => !selectedSet.has(c.id));

  const newMeld: TableMeld = {
    id: `r${state.roundNumber}-m${state.tableMelds.length + 1}`,
    type: 'RUN',
    ownerId: playerId,
    isTouchedByOther: false, // Self-Locked until another player lays off!
    isLockedHigh: chosen.isLockedHigh,
    cards: chosen.slots.map((s) => s.card),
    suit: chosen.suit,
    runSlots: chosen.slots,
  };

  const nextPlayers = state.players.map((p) =>
    p.id === playerId ? { ...p, hand: nextHand, hasOpened: true } : p
  );

  const log = makeLog(
    state.logs.length,
    targetPlayer.id,
    targetPlayer.name,
    `${targetPlayer.name} buka seri ${formatRunRange(chosen)} (${chosen.slots.length} kartu).`,
    'open'
  );

  const nextState: GameState = {
    ...state,
    players: nextPlayers,
    tableMelds: [...state.tableMelds, newMeld],
    openingResolvedCount: state.openingResolvedCount + 1,
    currentTurnIndex: findNextUnresolvedOpeningIndex(nextPlayers, playerIdx),
    moveCount: state.moveCount + 1,
    logs: appendLog(state.logs, log),
  };

  return finalizeOpeningIfComplete(nextState, rng);
}

export function declareBute(
  state: GameState,
  playerId: string,
  rng: () => number = Math.random
): GameState {
  if (state.phase !== 'OPENING') {
    throw new Error('Bute hanya berlaku pada fase pembukaan.');
  }

  const playerIdx = state.players.findIndex((p) => p.id === playerId);
  if (playerIdx === -1) {
    throw new Error(`Pemain ${playerId} tidak ditemukan.`);
  }
  const targetPlayer = state.players[playerIdx]!;
  if (targetPlayer.hasOpened || targetPlayer.isBute) {
    throw new Error(`${targetPlayer.name} sudah menyelesaikan fase pembukaan.`);
  }

  if (canPlayerOpen(targetPlayer.hand)) {
    throw new Error('Pemain masih memiliki seri pembuka yang sah dan tidak boleh Bute.');
  }

  const nextPlayers = state.players.map((p) =>
    p.id === playerId ? { ...p, isBute: true, hasOpened: false } : p
  );

  const log = makeLog(
    state.logs.length,
    targetPlayer.id,
    targetPlayer.name,
    `${targetPlayer.name} terkena BUTE (+50 poin) dan gugur dari ronde ini.`,
    'bute'
  );

  const nextState: GameState = {
    ...state,
    players: nextPlayers,
    openingResolvedCount: state.openingResolvedCount + 1,
    currentTurnIndex: findNextUnresolvedOpeningIndex(nextPlayers, playerIdx),
    moveCount: state.moveCount + 1,
    logs: appendLog(state.logs, log),
  };

  return finalizeOpeningIfComplete(nextState, rng);
}

export function applyTurnAction(
  state: GameState,
  playerId: string,
  action: TurnAction
): GameState {
  if (state.phase !== 'PLAYING') {
    throw new Error('Permainan tidak sedang berada di fase giliran normal.');
  }

  const currentPlayer = state.players[state.currentTurnIndex]!;
  if (currentPlayer.id !== playerId) {
    throw new Error(`Bukan giliran ${playerId}.`);
  }
  if (currentPlayer.isBute || currentPlayer.hand.length === 0) {
    throw new Error('Pemain tidak aktif di ronde ini.');
  }

  let nextPlayers = state.players;
  let nextMelds = state.tableMelds;
  let log: ActionLogEntry;
  let canTriggerPureWin = false;

  switch (action.type) {
    case 'NEW_RUN': {
      const selectedCards = selectCardsFromHand(currentPlayer.hand, action.cardIds);
      const placements = findValidRunPlacements(selectedCards, 3);
      if (placements.length === 0) {
        throw new Error('Seri baru tidak sah (minimal 3 kartu sekembang, minimal 1 kartu asli).');
      }
      const chosen =
        action.startVal !== undefined
          ? placements.find((p) => p.startVal === action.startVal)
          : placements[0];
      if (!chosen) {
        throw new Error('Posisi Seri tidak valid.');
      }

      const idSet = new Set(action.cardIds);
      const nextHand = currentPlayer.hand.filter((c) => !idSet.has(c.id));
      const newMeld: TableMeld = {
        id: `r${state.roundNumber}-m${state.tableMelds.length + 1}`,
        type: 'RUN',
        ownerId: playerId,
        isTouchedByOther: false,
        isLockedHigh: chosen.isLockedHigh,
        cards: chosen.slots.map((s) => s.card),
        suit: chosen.suit,
        runSlots: chosen.slots,
      };

      nextPlayers = state.players.map((p) =>
        p.id === playerId ? { ...p, hand: nextHand } : p
      );
      nextMelds = [...state.tableMelds, newMeld];
      log = makeLog(
        state.logs.length,
        playerId,
        currentPlayer.name,
        `${currentPlayer.name} turun Seri baru ${formatRunRange(chosen)}.`,
        'meld'
      );
      canTriggerPureWin = true;
      break;
    }

    case 'NEW_SET': {
      const selectedCards = selectCardsFromHand(currentPlayer.hand, action.cardIds);
      const check = validateNewSet(selectedCards, currentPlayer.hand);
      if (!check.valid || !check.setRank) {
        throw new Error(check.reason ?? 'Kembar baru tidak sah.');
      }

      const idSet = new Set(action.cardIds);
      const nextHand = currentPlayer.hand.filter((c) => !idSet.has(c.id));
      const newMeld: TableMeld = {
        id: `r${state.roundNumber}-m${state.tableMelds.length + 1}`,
        type: 'SET',
        ownerId: playerId,
        isTouchedByOther: false,
        isLockedHigh: false,
        cards: selectedCards,
        setRank: check.setRank,
      };

      nextPlayers = state.players.map((p) =>
        p.id === playerId ? { ...p, hand: nextHand } : p
      );
      nextMelds = [...state.tableMelds, newMeld];
      log = makeLog(
        state.logs.length,
        playerId,
        currentPlayer.name,
        `${currentPlayer.name} turun Kembar ${check.setRank} (${selectedCards.length} kartu, All-In).`,
        'meld'
      );
      canTriggerPureWin = true;
      break;
    }

    case 'LAY_OFF_RUN': {
      const targetMeld = state.tableMelds.find((m) => m.id === action.meldId);
      if (!targetMeld || targetMeld.type !== 'RUN') {
        throw new Error('Target Seri di meja tidak ditemukan.');
      }
      const selectedCards = selectCardsFromHand(currentPlayer.hand, action.cardIds);
      const placements = findValidRunLayOffs(selectedCards, targetMeld, playerId);
      if (placements.length === 0) {
        if (targetMeld.ownerId === playerId && !targetMeld.isTouchedByOther) {
          throw new Error(
            'Self-Lock: tidak boleh menempel ke Seri milik sendiri sebelum disentuh pemain lain.'
          );
        }
        throw new Error('Kartu tidak bisa ditempel ke Seri tersebut.');
      }

      const chosen =
        action.startVal !== undefined
          ? placements.find((p) => p.startVal === action.startVal)
          : placements[0];
      if (!chosen) {
        throw new Error('Posisi tempel Seri tidak valid.');
      }

      const idSet = new Set(action.cardIds);
      const nextHand = currentPlayer.hand.filter((c) => !idSet.has(c.id));

      const updatedMeld: TableMeld = {
        ...targetMeld,
        isTouchedByOther: targetMeld.isTouchedByOther || targetMeld.ownerId !== playerId,
        isLockedHigh: chosen.isLockedHigh,
        cards: chosen.slots.map((s) => s.card),
        runSlots: chosen.slots,
      };

      nextPlayers = state.players.map((p) =>
        p.id === playerId ? { ...p, hand: nextHand } : p
      );
      nextMelds = state.tableMelds.map((m) => (m.id === targetMeld.id ? updatedMeld : m));
      log = makeLog(
        state.logs.length,
        playerId,
        currentPlayer.name,
        `${currentPlayer.name} menempel ${selectedCards.length} kartu ke Seri → ${formatRunRange(
          chosen
        )}.`,
        'layoff'
      );
      canTriggerPureWin = true;
      break;
    }

    case 'LAY_OFF_SET': {
      const targetMeld = state.tableMelds.find((m) => m.id === action.meldId);
      if (!targetMeld || targetMeld.type !== 'SET') {
        throw new Error('Target Kembar di meja tidak ditemukan.');
      }
      const selectedCards = selectCardsFromHand(currentPlayer.hand, action.cardIds);
      const check = validateSetLayOff(selectedCards, targetMeld, currentPlayer.hand);
      if (!check.valid) {
        throw new Error(check.reason ?? 'Kartu tidak bisa ditempel ke Kembar tersebut.');
      }

      const idSet = new Set(action.cardIds);
      const nextHand = currentPlayer.hand.filter((c) => !idSet.has(c.id));

      const updatedMeld: TableMeld = {
        ...targetMeld,
        isTouchedByOther: targetMeld.isTouchedByOther || targetMeld.ownerId !== playerId,
        cards: [...targetMeld.cards, ...selectedCards],
      };

      nextPlayers = state.players.map((p) =>
        p.id === playerId ? { ...p, hand: nextHand } : p
      );
      nextMelds = state.tableMelds.map((m) => (m.id === targetMeld.id ? updatedMeld : m));
      log = makeLog(
        state.logs.length,
        playerId,
        currentPlayer.name,
        `${currentPlayer.name} menempel ${selectedCards.length} kartu ke Kembar ${targetMeld.setRank}.`,
        'layoff'
      );
      canTriggerPureWin = true;
      break;
    }

    case 'DISCARD_DEAD': {
      if (hasAnyLegalPlay(currentPlayer.hand, state.tableMelds, playerId)) {
        throw new Error(
          'Tidak boleh buang kartu mati: masih ada langkah turun/tempel yang sah!'
        );
      }

      const [discarded] = selectCardsFromHand(currentPlayer.hand, [action.cardId]);
      const nextHand = currentPlayer.hand.filter((c) => c.id !== action.cardId);

      nextPlayers = state.players.map((p) =>
        p.id === playerId
          ? {
              ...p,
              hand: nextHand,
              deadCards: [...p.deadCards, discarded!],
              finishedViaDiscard: nextHand.length === 0 ? true : p.finishedViaDiscard,
            }
          : p
      );
      log = makeLog(
        state.logs.length,
        playerId,
        currentPlayer.name,
        `${currentPlayer.name} buntu & membuang 1 kartu mati (${nextHand.length} kartu tersisa).`,
        'discard'
      );
      canTriggerPureWin = false;
      break;
    }
  }

  let nextLogs = appendLog(state.logs, log);
  const updatedCurrentPlayer = nextPlayers[state.currentTurnIndex]!;

  // Track consecutive buntu streak within 1 full rotation:
  // Any Action A/B resets the streak because table melds changed; Action C records playerId.
  const prevBuntu = state.consecutiveBuntuIds ?? [];
  const nextBuntuIds =
    action.type === 'DISCARD_DEAD'
      ? prevBuntu.includes(playerId)
        ? prevBuntu
        : [...prevBuntu, playerId]
      : [];

  // 1. Check Pure Victory (Action A or B emptied the player's hand!)
  if (canTriggerPureWin && updatedCurrentPlayer.hand.length === 0) {
    const scoring = calculateRoundScoring({
      roundNumber: state.roundNumber,
      players: nextPlayers,
      winnerId: playerId,
      wonByAllOthersBute: false,
      currentDealerIndex: state.dealerIndex,
      fixedDealerId: state.fixedDealerId,
      targetScore: state.targetScore,
    });

    nextLogs = appendLog(
      nextLogs,
      makeLog(
        nextLogs.length,
        playerId,
        currentPlayer.name,
        `🏆 ${currentPlayer.name} MENANG MURNI! Kartu habis (-50 poin).`,
        'win'
      )
    );
    const enriched = enrichExtremeRoundOutcome({
      state,
      summary: scoring.summary,
      players: scoring.updatedPlayers,
      logs: nextLogs,
    });

    return {
      ...state,
      phase: 'ROUND_OVER',
      players: scoring.updatedPlayers,
      tableMelds: nextMelds,
      consecutiveBuntuIds: [],
      fixedDealerId: scoring.fixedDealerId,
      lastRoundSummary: enriched.summary,
      lastExtremeEvent: enriched.extremeEvent,
      roundHistory: [...state.roundHistory, enriched.summary],
      logs: enriched.logs,
    };
  }

  // Trigger Hazri's 5th Joker trick if eligible before advancing turn
  const hazriResult = maybeTriggerHazriFifthJoker({
    state,
    players: nextPlayers,
    playerId,
    actionType: action.type,
    logs: nextLogs,
  });
  nextPlayers = hazriResult.players;
  nextLogs = hazriResult.logs;

  // 2. Find next active player who still has cards
  const nextTurnIndex = findNextPlayableIndex(nextPlayers, state.currentTurnIndex);

  // 3. Stalemate: either all active players have 0 cards via Action C,
  // OR all remaining active players with cards were buntu in 1 full rotation!
  const remainingActiveWithCards = nextPlayers.filter(
    (p) => !p.isBute && p.hand.length > 0
  );
  const allBuntuInOneRotation =
    action.type === 'DISCARD_DEAD' &&
    remainingActiveWithCards.length > 0 &&
    remainingActiveWithCards.every((p) => nextBuntuIds.includes(p.id));

  if (nextTurnIndex === -1 || allBuntuInOneRotation) {
    const scoring = calculateRoundScoring({
      roundNumber: state.roundNumber,
      players: nextPlayers,
      winnerId: null,
      wonByAllOthersBute: false,
      currentDealerIndex: state.dealerIndex,
      fixedDealerId: state.fixedDealerId,
      targetScore: state.targetScore,
    });

    nextLogs = appendLog(
      nextLogs,
      makeLog(
        nextLogs.length,
        'system',
        'Sistem',
        allBuntuInOneRotation
          ? 'Semua pemain buntu dalam 1 putaran! Ronde langsung berakhir (Stalemate).'
          : 'Buntu Total (Stalemate)! Tidak ada pemenang murni; semua kartu mati dihitung poin.',
        'info'
      )
    );

    const enriched = enrichExtremeRoundOutcome({
      state,
      summary: scoring.summary,
      players: scoring.updatedPlayers,
      logs: nextLogs,
    });

    return {
      ...state,
      phase: 'ROUND_OVER',
      players: scoring.updatedPlayers,
      tableMelds: nextMelds,
      consecutiveBuntuIds: nextBuntuIds,
      fixedDealerId: scoring.fixedDealerId,
      lastRoundSummary: enriched.summary,
      lastExtremeEvent: enriched.extremeEvent,
      roundHistory: [...state.roundHistory, enriched.summary],
      logs: enriched.logs,
    };
  }

  return {
    ...state,
    players: nextPlayers,
    tableMelds: nextMelds,
    consecutiveBuntuIds: nextBuntuIds,
    currentTurnIndex: nextTurnIndex,
    moveCount: state.moveCount + 1,
    lastExtremeEvent: hazriResult.extremeEvent,
    logs: nextLogs,
  };
}

export function startNextRound(
  state: GameState,
  rng: () => number = Math.random,
  overrideDeck?: readonly Card[]
): GameState {
  if (state.phase !== 'ROUND_OVER' || !state.lastRoundSummary) {
    throw new Error('Ronde belum selesai.');
  }

  const nextDealerIdx = state.players.findIndex(
    (p) => p.id === state.lastRoundSummary!.nextDealerId
  );
  const dealerIndex = nextDealerIdx >= 0 ? nextDealerIdx : 0;
  const firstTurnPlayerId = state.lastRoundSummary.nextFirstPlayerId;
  const firstTurnIdx = state.players.findIndex((p) => p.id === firstTurnPlayerId);
  const resolvedStartIdx = firstTurnIdx >= 0 ? firstTurnIdx : dealerIndex;
  const dealt = dealRound(rng, overrideDeck, state.wildcardPointValue);
  const nextRoundNumber = state.roundNumber + 1;

  const nextPlayers: PlayerState[] = state.players.map((p, idx) => ({
    ...p,
    hand: dealt.hands[idx]!,
    deadCards: [],
    isBute: false,
    hasOpened: false,
    finishedViaDiscard: false,
    hazriCheatUsedThisRound: false,
  }));

  const dealer = nextPlayers[dealerIndex]!;
  const firstRunner = nextPlayers[resolvedStartIdx]!;
  const fixedNote =
    state.fixedDealerId === dealer.id ? ' (Ketua RT)' : '';

  const log = makeLog(
    state.logs.length,
    dealer.id,
    dealer.name,
    `Ronde ${nextRoundNumber} dimulai. Pengocok: ${dealer.name}${fixedNote} • Jalan duluan: ${firstRunner.name}. Poh: ${dealt.currentPohRank}.`,
    'info'
  );

  return {
    ...state,
    roundNumber: nextRoundNumber,
    phase: 'OPENING',
    players: nextPlayers,
    dealerIndex,
    firstTurnPlayerId: firstRunner.id,
    currentTurnIndex: resolvedStartIdx,
    openingResolvedCount: 0,
    pohIndicatorCard: dealt.pohIndicatorCard,
    currentPohRank: dealt.currentPohRank,
    remainingDeck: dealt.remainingDeck,
    tableMelds: [],
    consecutiveBuntuIds: [],
    redealCount: 0,
    moveCount: 0,
    lastRoundSummary: null,
    lastExtremeEvent: null,
    logs: appendLog(state.logs, log),
  };
}
