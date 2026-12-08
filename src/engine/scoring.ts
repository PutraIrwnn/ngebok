import type {
  PlayerState,
  RoundPlayerScore,
  RoundSummary,
  RtCeremonyInfo,
} from './types';

const RT_FUNNY_CEREMONIES: readonly { title: string; quip: string }[] = [
  {
    title: 'RT 01 Tukang Kocok Abadi',
    quip: 'Resmi dilantik! Semua poin warga balik 0, Pak RT langsung pegang dek.',
  },
  {
    title: 'Ketua RT Bawa Stempel',
    quip: 'Stempel RT sudah diketok! Kocok yang kenceng biar warga tidak protes.',
  },
  {
    title: 'Pak RT Pos Ronda',
    quip: 'Karena paling rajin nabung poin, sekarang naik jabatan jadi tukang ngocok!',
  },
  {
    title: 'RT Spesialis Kartu Mati',
    quip: 'Selamat menikmati seragam dinas RT! Poin meja resmi di-reset ke 0.',
  },
  {
    title: 'Ketua RT Modal Poh',
    quip: 'Warga boleh senang poin balik 0, tapi kocokan berikutnya di tangan Pak RT!',
  },
  {
    title: 'Juragan Stempel RT 05',
    quip: 'Sah! Jabatan RT berlaku sampai ada warga lain yang tembus batas poin.',
  },
];

function pickRandomRtCeremony(roundNumber: number): { title: string; quip: string } {
  const idx = Math.floor(Math.random() * RT_FUNNY_CEREMONIES.length);
  return RT_FUNNY_CEREMONIES[(idx + roundNumber) % RT_FUNNY_CEREMONIES.length]!;
}

export interface CalculateRoundScoringInput {
  roundNumber: number;
  players: readonly PlayerState[];
  winnerId: string | null;
  wonByAllOthersBute: boolean;
  currentDealerIndex: number;
  fixedDealerId: string | null;
  targetScore: 100 | 150 | 200;
}

export interface CalculateRoundScoringOutput {
  updatedPlayers: PlayerState[];
  nextDealerIndex: number;
  fixedDealerId: string | null;
  summary: RoundSummary;
}

function sumCardsPoints(player: PlayerState): number {
  let sum = 0;
  for (const c of player.hand) sum += c.pointValue;
  for (const c of player.deadCards) sum += c.pointValue;
  return sum;
}

function pickHighestScorerClockwise(
  candidates: readonly { player: PlayerState; index: number }[],
  currentDealerIndex: number,
  playerCount: number
): { player: PlayerState; index: number } {
  return [...candidates].sort((a, b) => {
    if (b.player.totalScore !== a.player.totalScore) {
      return b.player.totalScore - a.player.totalScore;
    }
    const distA = (a.index - currentDealerIndex + playerCount) % playerCount;
    const distB = (b.index - currentDealerIndex + playerCount) % playerCount;
    return distA - distB;
  })[0]!;
}

function pickLowestRoundDeltaClockwise(
  entries: readonly { entry: RoundPlayerScore; index: number }[],
  currentDealerIndex: number,
  playerCount: number
): RoundPlayerScore {
  return [...entries].sort((a, b) => {
    if (a.entry.delta !== b.entry.delta) {
      return a.entry.delta - b.entry.delta;
    }
    const distA = (a.index - currentDealerIndex + playerCount) % playerCount;
    const distB = (b.index - currentDealerIndex + playerCount) % playerCount;
    return distA - distB;
  })[0]!.entry;
}

export function calculateRoundScoring(
  input: CalculateRoundScoringInput
): CalculateRoundScoringOutput {
  const {
    roundNumber,
    players,
    winnerId,
    wonByAllOthersBute,
    currentDealerIndex,
    fixedDealerId: prevFixedDealerId,
    targetScore,
  } = input;

  const isStalemate = winnerId === null;
  const scoreEntries: RoundPlayerScore[] = [];

  const accumulatedPlayers: PlayerState[] = players.map((p) => {
    let delta = 0;
    let reason: RoundPlayerScore['reason'] = 'CARDS_LEFT';

    if (winnerId !== null && p.id === winnerId) {
      delta = -50;
      reason = 'PURE_WIN';
    } else if (p.isBute) {
      delta = 50;
      reason = 'BUTE';
    } else {
      delta = sumCardsPoints(p);
      reason = isStalemate ? 'STALEMATE' : 'CARDS_LEFT';
    }

    const newTotal = p.totalScore + delta;
    scoreEntries.push({
      playerId: p.id,
      playerName: p.name,
      delta,
      newTotal,
      preResetTotal: newTotal,
      reason,
      remainingCardsCount: p.hand.length,
      deadCardsCount: p.deadCards.length,
    });

    return {
      ...p,
      totalScore: newTotal,
      hasReachedTargetLimit: newTotal >= targetScore,
    };
  });

  // Determine Dealer & RT (Ketua RT):
  // First player to hit >= targetScore becomes RT, deals immediately next round,
  // and ALL cumulative scores reset back to 0 for the next cycle!
  let nextFixedDealerId: string | null = prevFixedDealerId;
  let nextDealerIndex = currentDealerIndex;
  let scoresResetToZero = false;
  let newlyCrownedRt: RtCeremonyInfo | null = null;
  let finalUpdatedPlayers: PlayerState[] = accumulatedPlayers;

  const indexedAccum = accumulatedPlayers.map((player, index) => ({ player, index }));
  const crossed = indexedAccum.filter((item) => item.player.totalScore >= targetScore);

  if (crossed.length > 0) {
    const chosen = pickHighestScorerClockwise(
      crossed,
      currentDealerIndex,
      accumulatedPlayers.length
    );
    nextFixedDealerId = chosen.player.id;
    nextDealerIndex = chosen.index;
    scoresResetToZero = true;

    const ceremony = pickRandomRtCeremony(roundNumber);
    newlyCrownedRt = {
      playerId: chosen.player.id,
      playerName: chosen.player.name,
      title: ceremony.title,
      quip: ceremony.quip,
      reachedScore: chosen.player.totalScore,
    };

    finalUpdatedPlayers = accumulatedPlayers.map((p) => ({
      ...p,
      totalScore: 0,
      hasReachedTargetLimit: false,
    }));

    for (const entry of scoreEntries) {
      entry.newTotal = 0;
    }
  } else if (prevFixedDealerId !== null) {
    // Current RT stays locked as dealer until someone reaches >= targetScore in the new 0-reset cycle
    const lockedIdx = accumulatedPlayers.findIndex((p) => p.id === prevFixedDealerId);
    nextDealerIndex = lockedIdx >= 0 ? lockedIdx : currentDealerIndex;
  } else {
    const highest = pickHighestScorerClockwise(
      indexedAccum,
      currentDealerIndex,
      accumulatedPlayers.length
    );
    nextDealerIndex = highest.index;
  }

  const nextDealerId = finalUpdatedPlayers[nextDealerIndex]!.id;
  const lowestRoundEntry = pickLowestRoundDeltaClockwise(
    scoreEntries.map((entry, index) => ({ entry, index })),
    currentDealerIndex,
    players.length
  );
  const nextFirstPlayerId = lowestRoundEntry.playerId;

  return {
    updatedPlayers: finalUpdatedPlayers,
    nextDealerIndex,
    fixedDealerId: nextFixedDealerId,
    summary: {
      roundNumber,
      winnerId,
      isStalemate,
      wonByAllOthersBute,
      scores: scoreEntries,
      nextDealerId,
      nextFirstPlayerId,
      fixedDealerId: nextFixedDealerId,
      scoresResetToZero,
      newlyCrownedRt,
    },
  };
}
