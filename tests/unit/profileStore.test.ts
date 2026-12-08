import { describe, expect, it } from 'vitest';
import {
  addFriendToActiveProfile,
  applyServerFriendState,
  buildFriendInviteUrl,
  createAccount,
  deleteAccount,
  exportProfileCode,
  getActiveProfile,
  getProfileWinRate,
  importProfileCode,
  loginAccount,
  logoutToGuest,
  parseFriendInput,
  RECOVERY_QUESTIONS,
  recordRoundOutcomeForActiveProfile,
  removeFriendFromActiveProfile,
  resetPinWithRecovery,
  mergeRecoveredServerProfile,
  syncFriendsSnapshot,
  updateActiveProfile,
  type ProfileRegistryState,
} from '../../src/profile/profileStore';
import type { RoundSummary } from '../../src/engine/types';

describe('profileStore: Account & Stats Registry', () => {
  it('creates accounts, enforces unique usernames & optional PIN login, and updates profiles', () => {
    const empty: ProfileRegistryState = { activeProfileId: null, profiles: [] };

    const { nextState: s1, profile: p1 } = createAccount(empty, {
      username: 'Putra_RT01',
      displayName: 'Bang Putra',
      avatarId: 'jawara',
      bio: 'Anti Bute',
      pin: '1234',
    });

    expect(p1.username).toBe('putra_rt01');
    expect(getActiveProfile(s1)?.id).toBe(p1.id);

    expect(() =>
      createAccount(s1, {
        username: 'putra_rt01',
        displayName: 'Duplicate',
        avatarId: 'cap',
      })
    ).toThrow(/terdaftar/i);

    const { nextState: s2, profile: p2 } = createAccount(s1, {
      username: 'budi_kopi',
      displayName: 'Mas Budi',
      avatarId: 'kopi',
    });
    expect(getActiveProfile(s2)?.id).toBe(p2.id);

    // Wrong PIN fails
    expect(() => loginAccount(s2, p1.id, '9999')).toThrow(/PIN/i);

    // Correct PIN succeeds
    const s3 = loginAccount(s2, p1.id, '1234');
    expect(getActiveProfile(s3)?.id).toBe(p1.id);

    const s4 = updateActiveProfile(s3, { displayName: 'Pak RT Putra', avatarId: 'batik' });
    expect(getActiveProfile(s4)?.displayName).toBe('Pak RT Putra');
    expect(getActiveProfile(s4)?.avatarId).toBe('batik');

    const s5 = logoutToGuest(s4);
    expect(getActiveProfile(s5)).toBeNull();

    const s6 = deleteAccount(s5, p2.id);
    expect(s6.profiles).toHaveLength(1);
  });

  it('records round career stats and exports/imports backup codes cleanly', () => {
    const { nextState: s1 } = createAccount(
      { activeProfileId: null, profiles: [] },
      { username: 'jawara99', displayName: 'Jawara', avatarId: 'cap' }
    );

    const summary: RoundSummary = {
      roundNumber: 1,
      winnerId: 'p1',
      isStalemate: false,
      wonByAllOthersBute: false,
      scores: [
        { playerId: 'p1', playerName: 'Jawara', delta: -50, newTotal: -50, reason: 'PURE_WIN', remainingCardsCount: 0, deadCardsCount: 0 },
        { playerId: 'p2', playerName: 'Bot Budi', delta: 50, newTotal: 50, reason: 'BUTE', remainingCardsCount: 21, deadCardsCount: 0 },
        { playerId: 'p3', playerName: 'Bot Sari', delta: 20, newTotal: 20, reason: 'CARDS_LEFT', remainingCardsCount: 3, deadCardsCount: 0 },
        { playerId: 'p4', playerName: 'Bot Raka', delta: 10, newTotal: 10, reason: 'CARDS_LEFT', remainingCardsCount: 1, deadCardsCount: 0 },
      ],
      nextDealerId: 'p2',
      nextFirstPlayerId: 'p1',
      fixedDealerId: null,
      newlyCrownedRt: {
        playerId: 'p1',
        playerName: 'Jawara',
        title: 'RT 01',
        quip: 'Test',
        reachedScore: 150,
      },
    };

    const s2 = recordRoundOutcomeForActiveProfile(s1, summary, 'p1');
    const updated = getActiveProfile(s2)!;
    expect(updated.stats.roundsPlayed).toBe(1);
    expect(updated.stats.pureWins).toBe(1);
    expect(updated.stats.rtCrowns).toBe(1);
    expect(updated.stats.bestRoundDelta).toBe(-50);

    const code = exportProfileCode(updated);
    expect(code.startsWith('NGB1:')).toBe(true);

    const { profile: imported } = importProfileCode(
      { activeProfileId: null, profiles: [] },
      code
    );
    expect(imported.username).toBe('jawara99');
    expect(imported.stats.pureWins).toBe(1);
    expect(imported.stats.rtCrowns).toBe(1);
  });

  it('assigns User IDs, computes winrate, and supports add/remove friends & invite links', () => {
    const { nextState: s1, profile: me } = createAccount(
      { activeProfileId: null, profiles: [] },
      { username: 'aku_main', displayName: 'Aku', avatarId: 'jawara' }
    );
    expect(me.userId).toMatch(/^NGB-[A-Z0-9]{5,}$/);
    expect(getProfileWinRate(me.stats)).toBe(0);

    // Prevent adding own User ID
    expect(() =>
      addFriendToActiveProfile(s1, { userId: me.userId, displayName: 'Self' })
    ).toThrow(/sendiri/i);

    // Add friend by raw User ID
    const s2 = addFriendToActiveProfile(s1, {
      userId: 'ngb-k9m2p',
      displayName: 'Mas Raka',
      avatarId: 'beanie',
      winRate: 55,
    });
    expect(getActiveProfile(s2)?.friends).toHaveLength(1);
    expect(getActiveProfile(s2)?.friends[0]?.userId).toBe('NGB-K9M2P');
    expect(getActiveProfile(s2)?.friends[0]?.winRate).toBe(55);

    // Invite link round-trip parses User ID, name, avatar & winrate
    const link = buildFriendInviteUrl(
      { ...me, stats: { ...me.stats, roundsPlayed: 4, pureWins: 3 } },
      'https://ngebok.ptradev.my.id'
    );
    const parsed = parseFriendInput(link);
    expect(parsed.userId).toBe(me.userId);
    expect(parsed.displayName).toBe('Aku');
    expect(parsed.avatarId).toBe('jawara');
    expect(parsed.winRate).toBe(75);

    // Remove friend cleanly
    const s3 = removeFriendFromActiveProfile(s2, 'NGB-K9M2P');
    expect(getActiveProfile(s3)?.friends).toHaveLength(0);
  });

  it('resets a forgotten PIN via recovery question and merges server-recovered accounts', () => {
    const { nextState: s1, profile } = createAccount(
      { activeProfileId: null, profiles: [] },
      {
        username: 'lupa_pin',
        displayName: 'Mas Lupa',
        avatarId: 'kopi',
        pin: '1122',
        recoveryQuestion: RECOVERY_QUESTIONS[0],
        recoveryAnswer: '  Bandung ',
      }
    );

    const loggedOut = logoutToGuest(s1);
    expect(() => resetPinWithRecovery(loggedOut, profile.id, 'Jakarta', '4321')).toThrow(/cocok/i);

    const resetState = resetPinWithRecovery(loggedOut, profile.id, 'BANDUNG', '4321');
    expect(getActiveProfile(resetState)?.pin).toBe('4321');
    expect(() => loginAccount(resetState, profile.id, '4321')).not.toThrow();

    // Merge recovered server payload into a fresh device state
    const { nextState: recoveredState, profile: merged } = mergeRecoveredServerProfile(
      { activeProfileId: null, profiles: [] },
      {
        userId: 'NGB-CLOUD9',
        username: 'perantau',
        displayName: 'Bang Perantau',
        avatarId: 'batik',
        bio: 'Pulih dari server',
        stats: {
          roundsPlayed: 12,
          pureWins: 6,
          rtCrowns: 2,
          buteCount: 1,
          bestRoundDelta: -45,
        },
        friends: [],
        recoveryQuestion: RECOVERY_QUESTIONS[1],
        newPin: '8899',
        recoveryAnswer: 'Mochi',
      }
    );
    expect(getActiveProfile(recoveredState)?.userId).toBe('NGB-CLOUD9');
    expect(merged.pin).toBe('8899');
    expect(merged.stats.pureWins).toBe(6);
    expect(merged.recoveryAnswer).toBe('mochi');
  });

  it('keeps state reference identical when applyServerFriendState or syncFriendsSnapshot receive unchanged data', () => {
    const empty: ProfileRegistryState = { activeProfileId: null, profiles: [] };
    const { nextState: s1, profile: active } = createAccount(empty, {
      username: 'putra_test',
      displayName: 'Putra',
      avatarId: 'cap',
    });
    const friend = {
      userId: 'NGB-FR111',
      displayName: 'Hazri',
      username: 'hazri',
      avatarId: 'kopi' as const,
      winRate: 50,
      roundsPlayed: 10,
      addedAt: 1000,
    };

    const s2 = applyServerFriendState(s1, active.userId, {
      friends: [friend],
      incomingRequests: [],
      outgoingRequests: [],
    });
    expect(s2).not.toBe(s1);

    // Repeating with identical friend state should return exact same object reference
    const s2Same = applyServerFriendState(s2, active.userId, {
      friends: [{ ...friend }],
      incomingRequests: [],
      outgoingRequests: [],
    });
    expect(s2Same).toBe(s2);

    // Repeating live friend snapshot with identical values should also keep reference intact
    const s3Same = syncFriendsSnapshot(s2, [
      {
        userId: 'NGB-FR111',
        displayName: 'Hazri',
        username: 'hazri',
        avatarId: 'kopi',
        winRate: 50,
        roundsPlayed: 10,
      },
    ]);
    expect(s3Same).toBe(s2);
  });
});
