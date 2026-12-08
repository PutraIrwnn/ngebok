import { describe, it, expect } from 'vitest';
import {
  createMatch,
  submitOpeningRun,
  declareBute,
  applyTurnAction,
  startNextRound,
} from '../../src/engine/gameEngine';
import type { Card, GameState, StandardRank } from '../../src/engine/types';

function c(
  rank: Card['rank'],
  suit: Card['suit'],
  copy = '1',
  pohRank: StandardRank = '9'
): Card {
  const isWildcard = rank === 'JOKER' || rank === pohRank;
  const pointValue =
    isWildcard || rank === 'A' || rank === 'J' || rank === 'Q' || rank === 'K'
      ? 10
      : Number(rank);
  return { id: `${rank}-${suit}-${copy}`, suit, rank, isWildcard, pointValue };
}

function makeCustomState(overrides: Partial<GameState>): GameState {
  const base = createMatch({ rng: () => 0.42 });
  return { ...base, ...overrides };
}

describe('gameEngine: Opening Phase & Edge Cases', () => {
  it('requires all 4 players to resolve opening before entering PLAYING, and Self-Locks opening runs', () => {
    const p1Hand = [
      c('2', 'SPADES'),
      c('3', 'SPADES'),
      c('4', 'SPADES'),
      c('5', 'SPADES'),
      c('6', 'SPADES'),
      c('K', 'HEARTS'),
    ];
    const p2Hand = [
      c('7', 'CLUBS'),
      c('8', 'CLUBS'),
      c('10', 'CLUBS'),
      c('J', 'CLUBS'),
      c('9', 'DIAMONDS', 'poh', '9'), // Wildcard bridging 7-8-[9]-10-J
      c('2', 'HEARTS'),
    ];
    const p3ButeHand = [c('2', 'SPADES', 'b1'), c('5', 'HEARTS', 'b2'), c('K', 'DIAMONDS', 'b3')];
    const p4Hand = [
      c('10', 'HEARTS'),
      c('J', 'HEARTS'),
      c('Q', 'HEARTS'),
      c('K', 'HEARTS'),
      c('A', 'HEARTS'),
    ];

    let state = makeCustomState({
      phase: 'OPENING',
      dealerIndex: 0,
      currentTurnIndex: 0,
      openingResolvedCount: 0,
      currentPohRank: '9',
      tableMelds: [],
      players: [
        {
          id: 'p1',
          name: 'Kamu',
          isBot: false,
          hand: p1Hand,
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p2',
          name: 'Bot Budi',
          isBot: true,
          hand: p2Hand,
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p3',
          name: 'Bot Sari',
          isBot: true,
          hand: p3ButeHand,
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p4',
          name: 'Bot Raka',
          isBot: true,
          hand: p4Hand,
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
      ],
    });

    // p1 cannot fake Bute when holding a valid opening run
    expect(() => declareBute(state, 'p1')).toThrow();

    // p1 opens 2-3-4-5♠
    state = submitOpeningRun(state, 'p1', [
      p1Hand[0]!.id,
      p1Hand[1]!.id,
      p1Hand[2]!.id,
      p1Hand[3]!.id,
    ]);
    expect(state.phase).toBe('OPENING'); // Still waiting for p2, p3, p4!
    expect(state.currentTurnIndex).toBe(1);
    expect(state.tableMelds[0]?.ownerId).toBe('p1');
    expect(state.tableMelds[0]?.isTouchedByOther).toBe(false);

    // p2 opens 7-8-[Poh]-10♣
    state = submitOpeningRun(state, 'p2', [
      p2Hand[0]!.id,
      p2Hand[1]!.id,
      p2Hand[4]!.id,
      p2Hand[2]!.id,
    ]);
    expect(state.phase).toBe('OPENING');
    expect(state.currentTurnIndex).toBe(2);

    // p3 is genuinely Bute
    state = declareBute(state, 'p3');
    expect(state.phase).toBe('OPENING');
    expect(state.players[2]?.isBute).toBe(true);
    expect(state.currentTurnIndex).toBe(3);

    // p4 opens 10-J-Q-K♥ -> all 4 resolved -> transitions to PLAYING!
    state = submitOpeningRun(state, 'p4', [
      p4Hand[0]!.id,
      p4Hand[1]!.id,
      p4Hand[2]!.id,
      p4Hand[3]!.id,
    ]);
    expect(state.phase).toBe('PLAYING');
    expect(state.currentTurnIndex).toBe(0); // Dealer p1 goes first

    // Verify Self-Lock on p1's opening run: p1 CANNOT lay off 6♠ onto their own opening run!
    const p1MeldId = state.tableMelds[0]!.id;
    expect(() =>
      applyTurnAction(state, 'p1', {
        type: 'LAY_OFF_RUN',
        meldId: p1MeldId,
        cardIds: [p1Hand[4]!.id],
      })
    ).toThrow();
  });

  it('allows bots or any unresolved player to open in any order during OPENING phase (free-order opening)', () => {
    const run = (suit: Card['suit'], copy: string) => [
      c('2', suit, copy),
      c('3', suit, copy),
      c('4', suit, copy),
      c('5', suit, copy),
      c('K', 'HEARTS', copy),
    ];

    let state = makeCustomState({
      phase: 'OPENING',
      dealerIndex: 0,
      currentTurnIndex: 0,
      openingResolvedCount: 0,
      currentPohRank: '9',
      tableMelds: [],
      players: [
        {
          id: 'p1',
          name: 'Kamu',
          isBot: false,
          hand: run('SPADES', '1'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p2',
          name: 'Bot Budi',
          isBot: true,
          hand: run('CLUBS', '2'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p3',
          name: 'Bot Sari',
          isBot: true,
          hand: [c('2', 'DIAMONDS', 'b1'), c('7', 'CLUBS', 'b2')],
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p4',
          name: 'Bot Raka',
          isBot: true,
          hand: run('DIAMONDS', '4'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
      ],
    });

    // p4 (not dealer!) opens FIRST before p1!
    state = submitOpeningRun(
      state,
      'p4',
      state.players[3]!.hand.slice(0, 4).map((x) => x.id)
    );
    expect(state.phase).toBe('OPENING');
    expect(state.players[3]?.hasOpened).toBe(true);

    // p4 cannot open a second time
    expect(() =>
      submitOpeningRun(state, 'p4', state.players[3]!.hand.map((x) => x.id))
    ).toThrow();

    // p2 opens second, p3 declares Bute third -> still OPENING waiting for p1!
    state = submitOpeningRun(
      state,
      'p2',
      state.players[1]!.hand.slice(0, 4).map((x) => x.id)
    );
    state = declareBute(state, 'p3');
    expect(state.phase).toBe('OPENING');
    expect(state.openingResolvedCount).toBe(3);

    // Finally p1 opens -> all 4 resolved -> transitions to PLAYING starting at dealer (p1)!
    state = submitOpeningRun(
      state,
      'p1',
      state.players[0]!.hand.slice(0, 4).map((x) => x.id)
    );
    expect(state.phase).toBe('PLAYING');
    expect(state.currentTurnIndex).toBe(0);
    expect(state.tableMelds).toHaveLength(3);
  });

  it('redeals automatically without penalty when all 4 players are Bute', () => {
    const buteHand = (tag: string) => [
      c('2', 'SPADES', `${tag}1`),
      c('5', 'HEARTS', `${tag}2`),
      c('8', 'CLUBS', `${tag}3`),
    ];
    let state = makeCustomState({
      phase: 'OPENING',
      dealerIndex: 1,
      currentTurnIndex: 1,
      openingResolvedCount: 0,
      redealCount: 0,
      players: [
        {
          id: 'p1',
          name: 'Kamu',
          isBot: false,
          hand: buteHand('a'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 20,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p2',
          name: 'Bot Budi',
          isBot: true,
          hand: buteHand('b'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 30,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p3',
          name: 'Bot Sari',
          isBot: true,
          hand: buteHand('c'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 10,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p4',
          name: 'Bot Raka',
          isBot: true,
          hand: buteHand('d'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
      ],
    });

    state = declareBute(state, 'p2');
    state = declareBute(state, 'p3');
    state = declareBute(state, 'p4');
    state = declareBute(state, 'p1', () => 0.33);

    expect(state.phase).toBe('OPENING');
    expect(state.redealCount).toBe(1);
    expect(state.dealerIndex).toBe(1); // Same dealer!
    expect(state.players.every((p) => !p.isBute && p.hand.length === 21)).toBe(true);
    // No penalties applied!
    expect(state.players.map((p) => p.totalScore)).toEqual([20, 30, 10, 0]);
  });

  it('awards instant Pure Victory (-50) to sole survivor when 3 players are Bute', () => {
    const openHand = [
      c('2', 'SPADES'),
      c('3', 'SPADES'),
      c('4', 'SPADES'),
      c('5', 'SPADES'),
      c('K', 'HEARTS'),
    ];
    const buteHand = (tag: string) => [c('2', 'CLUBS', tag), c('7', 'DIAMONDS', tag)];

    let state = makeCustomState({
      phase: 'OPENING',
      dealerIndex: 0,
      currentTurnIndex: 0,
      openingResolvedCount: 0,
      players: [
        {
          id: 'p1',
          name: 'Kamu',
          isBot: false,
          hand: openHand,
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p2',
          name: 'Bot Budi',
          isBot: true,
          hand: buteHand('b'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p3',
          name: 'Bot Sari',
          isBot: true,
          hand: buteHand('c'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p4',
          name: 'Bot Raka',
          isBot: true,
          hand: buteHand('d'),
          deadCards: [],
          isBute: false,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
      ],
    });

    state = submitOpeningRun(state, 'p1', openHand.slice(0, 4).map((x) => x.id));
    state = declareBute(state, 'p2');
    state = declareBute(state, 'p3');
    state = declareBute(state, 'p4');

    expect(state.phase).toBe('ROUND_OVER');
    expect(state.lastRoundSummary?.winnerId).toBe('p1');
    expect(state.lastRoundSummary?.wonByAllOthersBute).toBe(true);
    expect(state.players[0]?.totalScore).toBe(-50);
    expect(state.players[1]?.totalScore).toBe(50);
    expect(state.players[2]?.totalScore).toBe(50);
    expect(state.players[3]?.totalScore).toBe(50);
  });
});

describe('gameEngine: Action C Gate, Pure Victory vs Stalemate, and Next Round', () => {
  it('rejects Action C when legal play exists, and does NOT award -50 when emptying hand via Action C', () => {
    const p1Card = c('2', 'HEARTS', '1');
    const p2CardA = c('4', 'CLUBS', '1');
    const p2CardB = c('7', 'DIAMONDS', '1');

    let state = makeCustomState({
      phase: 'PLAYING',
      dealerIndex: 0,
      currentTurnIndex: 0,
      tableMelds: [
        {
          id: 'm1',
          type: 'SET',
          ownerId: 'p2',
          isTouchedByOther: false,
          isLockedHigh: false,
          setRank: '4',
          cards: [c('4', 'SPADES', 't1'), c('4', 'HEARTS', 't2'), c('4', 'DIAMONDS', 't3')],
        },
      ],
      players: [
        {
          id: 'p1',
          name: 'Kamu',
          isBot: false,
          hand: [p1Card], // Completely stuck (cannot play 2♥ anywhere)
          deadCards: [],
          isBute: false,
          hasOpened: true,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p2',
          name: 'Bot Budi',
          isBot: true,
          hand: [p2CardA, p2CardB], // HAS a legal Set lay-off (4♣ onto m1)!
          deadCards: [],
          isBute: false,
          hasOpened: true,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p3',
          name: 'Bot Sari',
          isBot: true,
          hand: [],
          deadCards: [],
          isBute: true,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p4',
          name: 'Bot Raka',
          isBot: true,
          hand: [],
          deadCards: [],
          isBute: true,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
      ],
    });

    // p1 discards last card -> NO pure win, round continues to p2!
    state = applyTurnAction(state, 'p1', { type: 'DISCARD_DEAD', cardId: p1Card.id });
    expect(state.phase).toBe('PLAYING');
    expect(state.players[0]?.hand).toHaveLength(0);
    expect(state.players[0]?.deadCards).toHaveLength(1);
    expect(state.players[0]?.finishedViaDiscard).toBe(true);
    expect(state.currentTurnIndex).toBe(1);

    // p2 MUST NOT be allowed to discard because 4♣ can lay off onto Set m1
    expect(() =>
      applyTurnAction(state, 'p2', { type: 'DISCARD_DEAD', cardId: p2CardB.id })
    ).toThrow();

    // p2 lays off 4♣ -> now holds only 7♦ (stuck)
    state = applyTurnAction(state, 'p2', {
      type: 'LAY_OFF_SET',
      meldId: 'm1',
      cardIds: [p2CardA.id],
    });
    expect(state.phase).toBe('PLAYING');
    // p1 has 0 cards, p3 & p4 are Bute, so turn wraps right back to p2!
    expect(state.currentTurnIndex).toBe(1);

    // p2 discards last card 7♦ -> all active players have 0 cards -> STALEMATE!
    state = applyTurnAction(state, 'p2', { type: 'DISCARD_DEAD', cardId: p2CardB.id });
    expect(state.phase).toBe('ROUND_OVER');
    expect(state.lastRoundSummary?.isStalemate).toBe(true);
    expect(state.lastRoundSummary?.winnerId).toBeNull();
    expect(state.players[0]?.totalScore).toBe(2); // deadCard 2♥
    expect(state.players[1]?.totalScore).toBe(7); // deadCard 7♦
    expect(state.players[2]?.totalScore).toBe(50); // Bute
    expect(state.players[3]?.totalScore).toBe(50); // Bute

    // Advancing to next round preserves scores and rotates dealer
    const next = startNextRound(state, () => 0.25);
    expect(next.roundNumber).toBe(2);
    expect(next.phase).toBe('OPENING');
    expect(next.players.every((p) => p.hand.length === 21 && !p.isBute)).toBe(true);
    expect(next.players[0]?.totalScore).toBe(2);
  });

  it('ends the round immediately as Stalemate once all active players are buntu in 1 full rotation (and resets streak on any meld/layoff)', () => {
    const p1Cards = [c('2', 'HEARTS', '1'), c('5', 'CLUBS', '1'), c('8', 'DIAMONDS', '1')];
    const p2Cards = [c('3', 'SPADES', '1'), c('6', 'HEARTS', '1'), c('10', 'DIAMONDS', '1')];
    const p3Cards = [c('7', 'CLUBS', '1'), c('K', 'SPADES', '1')];

    let state = makeCustomState({
      phase: 'PLAYING',
      dealerIndex: 0,
      currentTurnIndex: 0,
      tableMelds: [],
      players: [
        {
          id: 'p1',
          name: 'Kamu',
          isBot: false,
          hand: p1Cards,
          deadCards: [],
          isBute: false,
          hasOpened: true,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p2',
          name: 'Bot Budi',
          isBot: true,
          hand: p2Cards,
          deadCards: [],
          isBute: false,
          hasOpened: true,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p3',
          name: 'Bot Sari',
          isBot: true,
          hand: p3Cards,
          deadCards: [],
          isBute: false,
          hasOpened: true,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
        {
          id: 'p4',
          name: 'Bot Raka',
          isBot: true,
          hand: [],
          deadCards: [],
          isBute: true,
          hasOpened: false,
          finishedViaDiscard: false,
          totalScore: 0,
          hasReachedTargetLimit: false,
        },
      ],
    });

    // p1 discards -> round continues
    state = applyTurnAction(state, 'p1', { type: 'DISCARD_DEAD', cardId: p1Cards[0]!.id });
    expect(state.phase).toBe('PLAYING');

    // p2 discards -> round continues
    state = applyTurnAction(state, 'p2', { type: 'DISCARD_DEAD', cardId: p2Cards[0]!.id });
    expect(state.phase).toBe('PLAYING');

    // p3 discards -> ALL 3 active players have been buntu in 1 full rotation -> immediate ROUND_OVER!
    state = applyTurnAction(state, 'p3', { type: 'DISCARD_DEAD', cardId: p3Cards[0]!.id });
    expect(state.phase).toBe('ROUND_OVER');
    expect(state.lastRoundSummary?.isStalemate).toBe(true);
    expect(state.lastRoundSummary?.winnerId).toBeNull();

    // Verify all remaining hand + deadwood cards are totaled accurately
    expect(state.players[0]?.totalScore).toBe(2 + 5 + 8); // 15
    expect(state.players[1]?.totalScore).toBe(3 + 6 + 10); // 19
    expect(state.players[2]?.totalScore).toBe(7 + 10); // 17
    expect(state.players[3]?.totalScore).toBe(50); // Bute
  });

  it('gives first PLAYING turn in Round 2+ to previous round lowest scorer (and falls back clockwise if Bute)', () => {
    // Round 1 ended via stalemate where p4 (Bot Raka) scored lowest (+2), p1 scored +17, p2 +20, p3 Bute (+50)
    const endedRound = makeCustomState({
      roundNumber: 1,
      phase: 'ROUND_OVER',
      dealerIndex: 0,
      lastRoundSummary: {
        roundNumber: 1,
        winnerId: null,
        isStalemate: true,
        wonByAllOthersBute: false,
        scores: [
          { playerId: 'p1', playerName: 'Kamu', delta: 17, newTotal: 17, reason: 'STALEMATE', remainingCardsCount: 2, deadCardsCount: 0 },
          { playerId: 'p2', playerName: 'Bot Budi', delta: 20, newTotal: 20, reason: 'STALEMATE', remainingCardsCount: 2, deadCardsCount: 0 },
          { playerId: 'p3', playerName: 'Bot Sari', delta: 50, newTotal: 50, reason: 'BUTE', remainingCardsCount: 21, deadCardsCount: 0 },
          { playerId: 'p4', playerName: 'Bot Raka', delta: 2, newTotal: 2, reason: 'STALEMATE', remainingCardsCount: 1, deadCardsCount: 0 },
        ],
        nextDealerId: 'p3',
        nextFirstPlayerId: 'p4',
        fixedDealerId: null,
      },
    });

    let round2 = startNextRound(endedRound, () => 0.3);
    expect(round2.dealerIndex).toBe(2); // p3 deals
    expect(round2.firstTurnPlayerId).toBe('p4'); // p4 goes first

    // Inject known valid opening runs for all 4 players
    round2 = {
      ...round2,
      currentPohRank: '9',
      players: [
        { ...round2.players[0]!, hand: [c('2', 'SPADES'), c('3', 'SPADES'), c('4', 'SPADES'), c('5', 'SPADES'), c('K', 'HEARTS')] },
        { ...round2.players[1]!, hand: [c('2', 'HEARTS'), c('3', 'HEARTS'), c('4', 'HEARTS'), c('5', 'HEARTS'), c('K', 'SPADES')] },
        { ...round2.players[2]!, hand: [c('2', 'CLUBS'), c('3', 'CLUBS'), c('4', 'CLUBS'), c('5', 'CLUBS'), c('K', 'DIAMONDS')] },
        { ...round2.players[3]!, hand: [c('2', 'DIAMONDS'), c('3', 'DIAMONDS'), c('4', 'DIAMONDS'), c('5', 'DIAMONDS'), c('K', 'CLUBS')] },
      ],
    };

    round2 = submitOpeningRun(round2, 'p1', ['2-SPADES-1', '3-SPADES-1', '4-SPADES-1', '5-SPADES-1']);
    round2 = submitOpeningRun(round2, 'p2', ['2-HEARTS-1', '3-HEARTS-1', '4-HEARTS-1', '5-HEARTS-1']);
    round2 = submitOpeningRun(round2, 'p3', ['2-CLUBS-1', '3-CLUBS-1', '4-CLUBS-1', '5-CLUBS-1']);
    round2 = submitOpeningRun(round2, 'p4', ['2-DIAMONDS-1', '3-DIAMONDS-1', '4-DIAMONDS-1', '5-DIAMONDS-1']);

    expect(round2.phase).toBe('PLAYING');
    expect(round2.currentTurnIndex).toBe(3); // p4 (Bot Raka) starts first, NOT p1 (0) and NOT p3 (2)!

    // If p4 gets Bute during Round 2 opening, first turn falls back clockwise from p4 -> p1 (0)
    let fallbackRound = startNextRound(endedRound, () => 0.3);
    fallbackRound = {
      ...fallbackRound,
      currentPohRank: '9',
      players: [
        { ...fallbackRound.players[0]!, hand: [c('2', 'SPADES'), c('3', 'SPADES'), c('4', 'SPADES'), c('5', 'SPADES'), c('K', 'HEARTS')] },
        { ...fallbackRound.players[1]!, hand: [c('2', 'HEARTS'), c('3', 'HEARTS'), c('4', 'HEARTS'), c('5', 'HEARTS'), c('K', 'SPADES')] },
        { ...fallbackRound.players[2]!, hand: [c('2', 'CLUBS'), c('3', 'CLUBS'), c('4', 'CLUBS'), c('5', 'CLUBS'), c('K', 'DIAMONDS')] },
        { ...fallbackRound.players[3]!, hand: [c('2', 'DIAMONDS'), c('6', 'CLUBS'), c('K', 'HEARTS')] }, // Forced Bute
      ],
    };
    fallbackRound = submitOpeningRun(fallbackRound, 'p1', ['2-SPADES-1', '3-SPADES-1', '4-SPADES-1', '5-SPADES-1']);
    fallbackRound = submitOpeningRun(fallbackRound, 'p2', ['2-HEARTS-1', '3-HEARTS-1', '4-HEARTS-1', '5-HEARTS-1']);
    fallbackRound = submitOpeningRun(fallbackRound, 'p3', ['2-CLUBS-1', '3-CLUBS-1', '4-CLUBS-1', '5-CLUBS-1']);
    fallbackRound = declareBute(fallbackRound, 'p4');

    expect(fallbackRound.phase).toBe('PLAYING');
    expect(fallbackRound.currentTurnIndex).toBe(0); // p4 is Bute -> next clockwise active is p1 (0)
  });
});
