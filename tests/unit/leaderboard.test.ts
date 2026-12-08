import { describe, expect, it } from 'vitest';
import { AccountStore } from '../../server/accountStore';
import { RoomManager, type ClientConnection } from '../../server/roomManager';
import type { ServerWsMessage } from '../../src/network/protocol';
import {
  applyRoundToPeriodicStats,
  computeRoundRankPointsDelta,
  getPreviousWibPeriodKeys,
  getWibPeriodKeys,
} from '../../src/profile/leaderboard';

describe('leaderboard: Weekly / Monthly / Yearly Registered Account Rankings', () => {
  it('computes WIB period rollovers accurately at Monday 00:00 WIB and Jan 1 00:00 WIB', () => {
    // 2026-12-06 23:59:00 WIB (Sunday night) -> 2026-12-06T16:59:00Z
    const sunNightWib = Date.UTC(2026, 11, 6, 16, 59, 0);
    // 2026-12-07 00:00:00 WIB (Monday midnight) -> 2026-12-06T17:00:00Z
    const monStartWib = Date.UTC(2026, 11, 6, 17, 0, 0);

    const kSun = getWibPeriodKeys(sunNightWib);
    const kMon = getWibPeriodKeys(monStartWib);
    expect(kSun.weekly).not.toBe(kMon.weekly);
    expect(kMon.monthly).toBe('2026-12');
    expect(kMon.yearly).toBe('2026');

    const prevFromMon = getPreviousWibPeriodKeys(monStartWib);
    expect(prevFromMon.weekly).toBe(kSun.weekly);
    expect(prevFromMon.monthly).toBe('2026-11');
    expect(prevFromMon.yearly).toBe('2025');

    // 2026-12-31 23:59:00 WIB -> 2026-12-31T16:59:00Z vs 2027-01-01 00:00:00 WIB -> 2026-12-31T17:00:00Z
    const newYearsEveWib = Date.UTC(2026, 11, 31, 16, 59, 0);
    const newYearWib = Date.UTC(2026, 11, 31, 17, 0, 0);
    expect(getWibPeriodKeys(newYearsEveWib).yearly).toBe('2026');
    expect(getWibPeriodKeys(newYearsEveWib).monthly).toBe('2026-12');
    expect(getWibPeriodKeys(newYearWib).yearly).toBe('2027');
    expect(getWibPeriodKeys(newYearWib).monthly).toBe('2027-01');
  });

  it('applies Rank Points formula (+15 win, +3 safe, -5 bute clamped >= 0) and combines Solo + Online', () => {
    expect(computeRoundRankPointsDelta('PURE_WIN')).toBe(15);
    expect(computeRoundRankPointsDelta('CARDS_LEFT')).toBe(3);
    expect(computeRoundRankPointsDelta('STALEMATE')).toBe(3);
    expect(computeRoundRankPointsDelta('BUTE')).toBe(-5);

    const nowMs = Date.UTC(2026, 11, 14, 10, 0, 0); // Mon Dec 14 2026 17:00 WIB
    const lastWeekMs = nowMs - 7 * 86400000; // Mon Dec 7 2026 17:00 WIB (same month, previous week)

    const store = new AccountStore({ persistToDisk: false });

    // Player 1: synced 1 Solo Pure Win (+15) + 1 Online safe finish (+3) = 18 pts
    let soloP1 = applyRoundToPeriodicStats(undefined, {
      reason: 'PURE_WIN',
      nowMs,
    });
    // Also played last week so they are previous week's champion
    soloP1 = applyRoundToPeriodicStats(soloP1, {
      reason: 'PURE_WIN',
      nowMs: lastWeekMs,
    });

    store.syncAccount({
      userId: 'NGB-LB001',
      username: 'juara_ronda',
      displayName: 'Bang Juara',
      avatarId: 'jawara',
      stats: { roundsPlayed: 2, pureWins: 2, rtCrowns: 0, buteCount: 0, bestRoundDelta: -50 },
      soloPeriodic: soloP1,
    });
    store.recordOnlineRoundOutcome({
      userId: 'NGB-LB001',
      reason: 'CARDS_LEFT',
      delta: 12,
      nowMs,
    });

    // Player 2: 2 Online Pure Wins (+30) => should rank #1 ahead of Player 1 (18 pts)
    store.syncAccount({
      userId: 'NGB-LB002',
      username: 'ratu_remi',
      displayName: 'Teh Ratu',
      avatarId: 'hijab',
      stats: { roundsPlayed: 0, pureWins: 0, rtCrowns: 0, buteCount: 0, bestRoundDelta: null },
    });
    store.recordOnlineRoundOutcome({ userId: 'NGB-LB002', reason: 'PURE_WIN', delta: -50, nowMs });
    store.recordOnlineRoundOutcome({ userId: 'NGB-LB002', reason: 'PURE_WIN', delta: -50, nowMs });

    // Player 3: Bute on round 1 -> rankPoints clamped to 0, still listed with roundsPlayed = 1
    store.syncAccount({
      userId: 'NGB-LB003',
      username: 'korban_bute',
      displayName: 'Kang Bute',
      avatarId: 'kopi',
      stats: { roundsPlayed: 0, pureWins: 0, rtCrowns: 1, buteCount: 1, bestRoundDelta: 50 },
    });
    store.recordOnlineRoundOutcome({
      userId: 'NGB-LB003',
      reason: 'BUTE',
      crownedRt: true,
      delta: 50,
      nowMs,
    });

    const weekly = store.getLeaderboard('WEEKLY', 'NGB-LB001', nowMs);
    expect(weekly.totalAccounts).toBe(3);
    expect(weekly.entries[0]?.userId).toBe('NGB-LB002');
    expect(weekly.entries[0]?.rankPoints).toBe(30);
    expect(weekly.entries[0]?.onlineRounds).toBe(2);
    expect(weekly.entries[1]?.userId).toBe('NGB-LB001');
    expect(weekly.entries[1]?.rankPoints).toBe(18);
    expect(weekly.entries[1]?.soloRounds).toBe(1);
    expect(weekly.entries[1]?.onlineRounds).toBe(1);
    expect(weekly.entries[2]?.userId).toBe('NGB-LB003');
    expect(weekly.entries[2]?.rankPoints).toBe(0);

    expect(weekly.myEntry?.rank).toBe(2);
    expect(weekly.previousChampion?.userId).toBe('NGB-LB001');

    // Monthly & Yearly include this week's + last week's (still Dec 2026)
    const monthly = store.getLeaderboard('MONTHLY', 'NGB-LB001', nowMs);
    expect(monthly.entries.find((e) => e.userId === 'NGB-LB001')?.rankPoints).toBe(33);
    const yearly = store.getLeaderboard('YEARLY', 'NGB-LB001', nowMs);
    expect(yearly.entries.find((e) => e.userId === 'NGB-LB001')?.rankPoints).toBe(33);
  });

  it('serves LEADERBOARD_RESULT from RoomManager with inline solo syncSnapshot', () => {
    const fixedNow = Date.UTC(2026, 11, 7, 10, 0, 0);
    const store = new AccountStore({ persistToDisk: false });
    const manager = new RoomManager({
      accountStore: store,
      now: () => fixedNow,
      disableTimers: true,
    });

    const sent: ServerWsMessage[] = [];
    const conn: ClientConnection = {
      id: 'conn-lb-1',
      send: (msg) => sent.push(msg),
    };

    const soloPeriodic = applyRoundToPeriodicStats(undefined, {
      reason: 'PURE_WIN',
      nowMs: fixedNow,
    });

    manager.getLeaderboard(conn, {
      period: 'WEEKLY',
      viewerUserId: 'NGB-SYNC1',
      syncSnapshot: {
        userId: 'NGB-SYNC1',
        username: 'warga_aktif',
        displayName: 'Warga Aktif',
        avatarId: 'batik',
        stats: { roundsPlayed: 1, pureWins: 1, rtCrowns: 0, buteCount: 0, bestRoundDelta: -50 },
        soloPeriodic,
      },
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.type).toBe('LEADERBOARD_RESULT');
    if (sent[0]?.type === 'LEADERBOARD_RESULT') {
      expect(sent[0].leaderboard.entries).toHaveLength(1);
      expect(sent[0].leaderboard.entries[0]?.rankPoints).toBe(15);
      expect(sent[0].leaderboard.myEntry?.rank).toBe(1);
    }
  });
});
