import type { RoundSummary } from '../engine/types';
import type { AvatarId } from './profileStore';

export type LeaderboardPeriod = 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type LeaderboardTierKey = 'weekly' | 'monthly' | 'yearly';

export interface PeriodBucketStats {
  rankPoints: number;
  roundsPlayed: number;
  pureWins: number;
  rtCrowns: number;
  buteCount: number;
}

export interface PeriodicStatsRecord {
  weekly: Record<string, PeriodBucketStats>;
  monthly: Record<string, PeriodBucketStats>;
  yearly: Record<string, PeriodBucketStats>;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  rankPoints: number;
  roundsPlayed: number;
  pureWins: number;
  rtCrowns: number;
  buteCount: number;
  winRate: number;
  soloRounds: number;
  onlineRounds: number;
}

export interface LeaderboardResponsePayload {
  period: LeaderboardPeriod;
  periodKey: string;
  periodLabel: string;
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  previousChampion: LeaderboardEntry | null;
  totalAccounts: number;
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function emptyPeriodBucket(): PeriodBucketStats {
  return {
    rankPoints: 0,
    roundsPlayed: 0,
    pureWins: 0,
    rtCrowns: 0,
    buteCount: 0,
  };
}

export function emptyPeriodicStats(): PeriodicStatsRecord {
  return {
    weekly: {},
    monthly: {},
    yearly: {},
  };
}

function getIsoWeekInfo(wibDate: Date): { year: number; week: number } {
  const d = new Date(
    Date.UTC(wibDate.getUTCFullYear(), wibDate.getUTCMonth(), wibDate.getUTCDate())
  );
  const dayNum = d.getUTCDay() || 7; // Mon=1 .. Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // Nearest Thursday decides ISO year
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: isoYear, week };
}

export function getWibPeriodKeys(tsMs: number = Date.now()): {
  weekly: string;
  monthly: string;
  yearly: string;
} {
  const wib = new Date(tsMs + WIB_OFFSET_MS);
  const year = wib.getUTCFullYear();
  const month = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const iso = getIsoWeekInfo(wib);
  return {
    weekly: `${iso.year}-W${String(iso.week).padStart(2, '0')}`,
    monthly: `${year}-${month}`,
    yearly: String(year),
  };
}

export function getPreviousWibPeriodKeys(tsMs: number = Date.now()): {
  weekly: string;
  monthly: string;
  yearly: string;
} {
  const wib = new Date(tsMs + WIB_OFFSET_MS);
  const prevWeekKeys = getWibPeriodKeys(tsMs - 7 * 86400000);
  const year = wib.getUTCFullYear();
  const monthIdx = wib.getUTCMonth(); // 0..11
  const prevMonthYear = monthIdx === 0 ? year - 1 : year;
  const prevMonth = String(monthIdx === 0 ? 12 : monthIdx).padStart(2, '0');
  return {
    weekly: prevWeekKeys.weekly,
    monthly: `${prevMonthYear}-${prevMonth}`,
    yearly: String(year - 1),
  };
}

export function periodToTierKey(period: LeaderboardPeriod): LeaderboardTierKey {
  switch (period) {
    case 'WEEKLY':
      return 'weekly';
    case 'MONTHLY':
      return 'monthly';
    case 'YEARLY':
      return 'yearly';
  }
}

export function formatPeriodLabel(period: LeaderboardPeriod, periodKey: string): string {
  if (period === 'WEEKLY') {
    const [yr, wk] = periodKey.split('-W');
    return wk && yr ? `Minggu ${Number(wk)} • ${yr} (WIB)` : `Mingguan (${periodKey})`;
  }
  if (period === 'MONTHLY') {
    const [yr, mo] = periodKey.split('-');
    const monthName = MONTH_NAMES_ID[Number(mo) - 1];
    return monthName && yr ? `${monthName} ${yr}` : `Bulanan (${periodKey})`;
  }
  return `Tahun ${periodKey}`;
}

export function computeRoundRankPointsDelta(
  reason: 'PURE_WIN' | 'BUTE' | 'CARDS_LEFT' | 'STALEMATE'
): number {
  if (reason === 'PURE_WIN') return 15;
  if (reason === 'BUTE') return -5;
  return 3;
}

export function applyRoundToBucket(
  prev: PeriodBucketStats | undefined,
  outcome: {
    reason: 'PURE_WIN' | 'BUTE' | 'CARDS_LEFT' | 'STALEMATE';
    crownedRt?: boolean;
  }
): PeriodBucketStats {
  const base = prev ?? emptyPeriodBucket();
  const delta = computeRoundRankPointsDelta(outcome.reason);
  return {
    rankPoints: Math.max(0, base.rankPoints + delta),
    roundsPlayed: base.roundsPlayed + 1,
    pureWins: base.pureWins + (outcome.reason === 'PURE_WIN' ? 1 : 0),
    rtCrowns: base.rtCrowns + (outcome.crownedRt ? 1 : 0),
    buteCount: base.buteCount + (outcome.reason === 'BUTE' ? 1 : 0),
  };
}

function pruneTierMap(
  tierMap: Record<string, PeriodBucketStats>,
  keepKeys: readonly string[],
  maxEntries = 6
): Record<string, PeriodBucketStats> {
  const entries = Object.entries(tierMap);
  if (entries.length <= maxEntries) return tierMap;

  const keepSet = new Set(keepKeys);
  const kept: Record<string, PeriodBucketStats> = {};
  const sortedKeys = entries
    .map(([k]) => k)
    .sort((a, b) => b.localeCompare(a));

  for (const key of sortedKeys) {
    if (keepSet.has(key) || Object.keys(kept).length < maxEntries) {
      const val = tierMap[key];
      if (val) kept[key] = val;
    }
  }
  return kept;
}

export function applyRoundToPeriodicStats(
  prev: PeriodicStatsRecord | undefined,
  outcome: {
    reason: 'PURE_WIN' | 'BUTE' | 'CARDS_LEFT' | 'STALEMATE';
    crownedRt?: boolean;
    nowMs?: number;
  }
): PeriodicStatsRecord {
  const nowMs = outcome.nowMs ?? Date.now();
  const keys = getWibPeriodKeys(nowMs);
  const prevKeys = getPreviousWibPeriodKeys(nowMs);
  const base = prev ?? emptyPeriodicStats();

  return {
    weekly: pruneTierMap(
      {
        ...base.weekly,
        [keys.weekly]: applyRoundToBucket(base.weekly[keys.weekly], outcome),
      },
      [keys.weekly, prevKeys.weekly]
    ),
    monthly: pruneTierMap(
      {
        ...base.monthly,
        [keys.monthly]: applyRoundToBucket(base.monthly[keys.monthly], outcome),
      },
      [keys.monthly, prevKeys.monthly]
    ),
    yearly: pruneTierMap(
      {
        ...base.yearly,
        [keys.yearly]: applyRoundToBucket(base.yearly[keys.yearly], outcome),
      },
      [keys.yearly, prevKeys.yearly]
    ),
  };
}

export function sanitizeBucket(raw?: Partial<PeriodBucketStats>): PeriodBucketStats {
  return {
    rankPoints:
      typeof raw?.rankPoints === 'number' && raw.rankPoints >= 0
        ? Math.floor(raw.rankPoints)
        : 0,
    roundsPlayed:
      typeof raw?.roundsPlayed === 'number' && raw.roundsPlayed >= 0
        ? Math.floor(raw.roundsPlayed)
        : 0,
    pureWins:
      typeof raw?.pureWins === 'number' && raw.pureWins >= 0
        ? Math.floor(raw.pureWins)
        : 0,
    rtCrowns:
      typeof raw?.rtCrowns === 'number' && raw.rtCrowns >= 0
        ? Math.floor(raw.rtCrowns)
        : 0,
    buteCount:
      typeof raw?.buteCount === 'number' && raw.buteCount >= 0
        ? Math.floor(raw.buteCount)
        : 0,
  };
}

export function mergePeriodicStatsRecords(
  existing: PeriodicStatsRecord | undefined,
  incoming: PeriodicStatsRecord | undefined
): PeriodicStatsRecord {
  const base = existing ?? emptyPeriodicStats();
  if (!incoming) return base;

  const mergeTier = (
    a: Record<string, PeriodBucketStats> | undefined,
    b: Record<string, PeriodBucketStats> | undefined
  ): Record<string, PeriodBucketStats> => {
    const out: Record<string, PeriodBucketStats> = { ...(a ?? {}) };
    if (!b || typeof b !== 'object') return out;
    for (const [key, rawVal] of Object.entries(b)) {
      if (!key || !rawVal || typeof rawVal !== 'object') continue;
      const incomingBucket = sanitizeBucket(rawVal);
      const current = out[key];
      if (!current) {
        out[key] = incomingBucket;
        continue;
      }
      if (incomingBucket.roundsPlayed > current.roundsPlayed) {
        out[key] = incomingBucket;
      } else if (incomingBucket.roundsPlayed === current.roundsPlayed) {
        out[key] = {
          rankPoints: Math.max(current.rankPoints, incomingBucket.rankPoints),
          roundsPlayed: current.roundsPlayed,
          pureWins: Math.max(current.pureWins, incomingBucket.pureWins),
          rtCrowns: Math.max(current.rtCrowns, incomingBucket.rtCrowns),
          buteCount: Math.max(current.buteCount, incomingBucket.buteCount),
        };
      }
    }
    return out;
  };

  return {
    weekly: mergeTier(base.weekly, incoming.weekly),
    monthly: mergeTier(base.monthly, incoming.monthly),
    yearly: mergeTier(base.yearly, incoming.yearly),
  };
}

export function sortLeaderboardEntries(
  entries: readonly Omit<LeaderboardEntry, 'rank'>[]
): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.rankPoints !== a.rankPoints) return b.rankPoints - a.rankPoints;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.pureWins !== a.pureWins) return b.pureWins - a.pureWins;
      if (b.roundsPlayed !== a.roundsPlayed) return b.roundsPlayed - a.roundsPlayed;
      return a.username.localeCompare(b.username);
    })
    .map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
}

export function buildPeriodLeaderboardFromRecords(params: {
  accounts: readonly {
    userId: string;
    username: string;
    displayName: string;
    avatarId: AvatarId;
    soloPeriodic?: PeriodicStatsRecord;
    onlinePeriodic?: PeriodicStatsRecord;
  }[];
  period: LeaderboardPeriod;
  viewerUserId?: string;
  nowMs?: number;
  limit?: number;
}): LeaderboardResponsePayload {
  const nowMs = params.nowMs ?? Date.now();
  const tier = periodToTierKey(params.period);
  const currentKey = getWibPeriodKeys(nowMs)[tier];
  const prevKey = getPreviousWibPeriodKeys(nowMs)[tier];

  const buildForKey = (key: string): LeaderboardEntry[] => {
    const raw: Omit<LeaderboardEntry, 'rank'>[] = [];
    for (const acc of params.accounts) {
      const solo = acc.soloPeriodic?.[tier]?.[key] ?? emptyPeriodBucket();
      const online = acc.onlinePeriodic?.[tier]?.[key] ?? emptyPeriodBucket();
      const roundsPlayed = solo.roundsPlayed + online.roundsPlayed;
      if (roundsPlayed <= 0) continue;

      const pureWins = solo.pureWins + online.pureWins;
      raw.push({
        userId: acc.userId,
        username: acc.username,
        displayName: acc.displayName,
        avatarId: acc.avatarId,
        rankPoints: solo.rankPoints + online.rankPoints,
        roundsPlayed,
        pureWins,
        rtCrowns: solo.rtCrowns + online.rtCrowns,
        buteCount: solo.buteCount + online.buteCount,
        winRate: Math.round((pureWins / roundsPlayed) * 100),
        soloRounds: solo.roundsPlayed,
        onlineRounds: online.roundsPlayed,
      });
    }
    return sortLeaderboardEntries(raw);
  };

  const ranked = buildForKey(currentKey);
  const prevRanked = buildForKey(prevKey);
  const limit = params.limit ?? 50;
  const normalizedViewer = params.viewerUserId?.trim().toUpperCase();
  const myEntry = normalizedViewer
    ? ranked.find((entry) => entry.userId === normalizedViewer) ?? null
    : null;

  return {
    period: params.period,
    periodKey: currentKey,
    periodLabel: formatPeriodLabel(params.period, currentKey),
    entries: ranked.slice(0, limit),
    myEntry,
    previousChampion: prevRanked[0] ?? null,
    totalAccounts: ranked.length,
  };
}

export function extractRoundOutcomeForPlayer(
  summary: RoundSummary,
  playerId: string
): { reason: 'PURE_WIN' | 'BUTE' | 'CARDS_LEFT' | 'STALEMATE'; crownedRt: boolean } | null {
  const entry = summary.scores.find((s) => s.playerId === playerId);
  if (!entry) return null;
  return {
    reason: entry.reason,
    crownedRt: summary.newlyCrownedRt?.playerId === playerId,
  };
}
