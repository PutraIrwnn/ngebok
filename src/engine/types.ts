export type Suit = 'SPADES' | 'HEARTS' | 'CLUBS' | 'DIAMONDS' | 'JOKER';
export type StandardSuit = Exclude<Suit, 'JOKER'>;

export type SoloDifficulty = 'EASY' | 'MEDIUM' | 'HARD' | 'EXTREME';
export type BotPersonaId =
  | 'budi'
  | 'sari'
  | 'raka'
  | 'hazri'
  | 'ikwan'
  | 'yoga'
  | 'rizky';

export interface ExtremeTableEvent {
  id: string;
  personaId: BotPersonaId;
  playerId: string;
  playerName: string;
  badge: string;
  emoji: string;
  message: string;
}

export interface ExtremeRoundHighlight {
  playerId: string;
  playerName: string;
  personaId: BotPersonaId;
  title: string;
  detail: string;
}

export type Rank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'JOKER';

export type StandardRank = Exclude<Rank, 'JOKER'>;

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
  isWildcard: boolean;
  pointValue: number;
}

export interface RunSlot {
  /** 1 = Low Ace, 2..10 = number cards, 11 = J, 12 = Q, 13 = K, 14 = High Ace */
  value: number;
  card: Card;
}

export interface RunPlacement {
  suit: StandardSuit;
  startVal: number;
  endVal: number;
  slots: RunSlot[];
  isLockedHigh: boolean;
}

export interface TableMeld {
  id: string;
  type: 'RUN' | 'SET';
  ownerId: string;
  isTouchedByOther: boolean;
  isLockedHigh: boolean;
  cards: Card[];
  /** Present when type === 'RUN' */
  suit?: StandardSuit;
  /** Ordered low-to-high slots when type === 'RUN' */
  runSlots?: RunSlot[];
  /** Present when type === 'SET' */
  setRank?: StandardRank;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  botPersonaId?: BotPersonaId;
  hazriCheatUsedThisRound?: boolean;
  hand: Card[];
  deadCards: Card[];
  isBute: boolean;
  hasOpened: boolean;
  finishedViaDiscard: boolean;
  totalScore: number;
  hasReachedTargetLimit: boolean;
}

export type GamePhase = 'OPENING' | 'PLAYING' | 'ROUND_OVER';

export interface RoundPlayerScore {
  playerId: string;
  playerName: string;
  delta: number;
  newTotal: number;
  preResetTotal?: number;
  reason: 'PURE_WIN' | 'BUTE' | 'CARDS_LEFT' | 'STALEMATE';
  remainingCardsCount: number;
  deadCardsCount: number;
}

export interface RtCeremonyInfo {
  playerId: string;
  playerName: string;
  title: string;
  quip: string;
  reachedScore: number;
}

export interface RoundSummary {
  roundNumber: number;
  winnerId: string | null;
  isStalemate: boolean;
  wonByAllOthersBute: boolean;
  scores: RoundPlayerScore[];
  nextDealerId: string;
  nextFirstPlayerId: string;
  fixedDealerId: string | null;
  scoresResetToZero?: boolean;
  newlyCrownedRt?: RtCeremonyInfo | null;
  extremeHighlights?: ExtremeRoundHighlight[];
}

export interface ActionLogEntry {
  id: string;
  playerId: string;
  playerName: string;
  message: string;
  type: 'info' | 'open' | 'bute' | 'meld' | 'layoff' | 'discard' | 'win' | 'redeal';
}

export type TurnAction =
  | {
      type: 'NEW_RUN';
      cardIds: string[];
      /** Optional explicit startVal when wildcard placement is ambiguous */
      startVal?: number;
    }
  | {
      type: 'NEW_SET';
      cardIds: string[];
    }
  | {
      type: 'LAY_OFF_RUN';
      meldId: string;
      cardIds: string[];
      /** Optional explicit startVal for the extended run when wildcard placement is ambiguous */
      startVal?: number;
    }
  | {
      type: 'LAY_OFF_SET';
      meldId: string;
      cardIds: string[];
    }
  | {
      type: 'DISCARD_DEAD';
      cardId: string;
    };

export interface GameState {
  roundNumber: number;
  phase: GamePhase;
  targetScore: 100 | 150 | 200;
  wildcardPointValue: number;
  soloDifficulty?: SoloDifficulty;
  players: PlayerState[];
  dealerIndex: number;
  fixedDealerId: string | null;
  firstTurnPlayerId: string | null;
  currentTurnIndex: number;
  openingResolvedCount: number;
  pohIndicatorCard: Card;
  currentPohRank: StandardRank;
  remainingDeck: Card[];
  tableMelds: TableMeld[];
  consecutiveBuntuIds: string[];
  redealCount: number;
  moveCount: number;
  lastRoundSummary: RoundSummary | null;
  lastExtremeEvent?: ExtremeTableEvent | null;
  roundHistory: RoundSummary[];
  logs: ActionLogEntry[];
}
