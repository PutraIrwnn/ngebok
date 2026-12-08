import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AccountStore } from '../../server/accountStore';
import { RECOVERY_QUESTIONS } from '../../src/profile/profileStore';

describe('server/AccountStore: Cloud Sync & Account Recovery', () => {
  it('syncs accounts, checks recovery metadata, verifies PIN / recovery answer, and persists to disk', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ngebok-accounts-'));

    try {
      const store1 = new AccountStore({ dataDir: tmpDir, persistToDisk: true });
      store1.syncAccount({
        userId: 'NGB-SRV01',
        username: 'pakrt_joss',
        displayName: 'Pak RT Joss',
        avatarId: 'jawara',
        bio: 'Ronda malam',
        stats: {
          roundsPlayed: 20,
          pureWins: 9,
          rtCrowns: 3,
          buteCount: 2,
          bestRoundDelta: -60,
        },
        friends: [
          {
            userId: 'NGB-FRD02',
            displayName: 'Kang Kopi',
            avatarId: 'kopi',
            addedAt: 1000,
          },
        ],
        pin: '2468',
        recoveryQuestion: RECOVERY_QUESTIONS[0],
        recoveryAnswer: 'Surabaya',
      });

      const metaByName = store1.checkRecoveryQuestion('@pakrt_joss');
      expect(metaByName.found).toBe(true);
      expect(metaByName.userId).toBe('NGB-SRV01');
      expect(metaByName.hasPin).toBe(true);
      expect(metaByName.recoveryQuestion).toBe(RECOVERY_QUESTIONS[0]);

      const metaById = store1.checkRecoveryQuestion('ngb-srv01');
      expect(metaById.found).toBe(true);
      expect(metaById.username).toBe('pakrt_joss');

      // Wrong PIN and wrong recovery answer fail
      expect(() =>
        store1.recoverAccount({
          identifier: 'pakrt_joss',
          method: 'PIN',
          secret: '0000',
        })
      ).toThrow(/PIN/i);

      expect(() =>
        store1.recoverAccount({
          identifier: 'NGB-SRV01',
          method: 'RECOVERY',
          secret: 'Malang',
        })
      ).toThrow(/Jawaban/i);

      // Valid recovery answer resets PIN and returns full account backup
      const recovered = store1.recoverAccount({
        identifier: 'NGB-SRV01',
        method: 'RECOVERY',
        secret: 'surabaya',
        newPin: '9753',
      });
      expect(recovered.displayName).toBe('Pak RT Joss');
      expect(recovered.stats.pureWins).toBe(9);
      expect(recovered.friends).toHaveLength(1);

      // Reload from disk in a fresh AccountStore instance (simulating server restart)
      const store2 = new AccountStore({ dataDir: tmpDir, persistToDisk: true });
      const recoveredWithNewPin = store2.recoverAccount({
        identifier: '@pakrt_joss',
        method: 'PIN',
        secret: '9753',
      });
      expect(recoveredWithNewPin.userId).toBe('NGB-SRV01');
      expect(recoveredWithNewPin.stats.rtCrowns).toBe(3);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports two-way friend requests, accept/decline confirmation, cancel, and mutual removal', () => {
    const store = new AccountStore({ persistToDisk: false });
    store.syncAccount({
      userId: 'NGB-AA111',
      username: 'andi_satu',
      displayName: 'Mas Andi',
      avatarId: 'cap',
      stats: { roundsPlayed: 4, pureWins: 2, rtCrowns: 0, buteCount: 0, bestRoundDelta: -50 },
    });
    store.syncAccount({
      userId: 'NGB-BB222',
      username: 'budi_dua',
      displayName: 'Mas Budi',
      avatarId: 'kopi',
      stats: { roundsPlayed: 3, pureWins: 1, rtCrowns: 0, buteCount: 0, bestRoundDelta: -20 },
    });

    // Andi sends friend request using @username -> pending until Budi confirms
    const sent = store.sendFriendRequest('NGB-AA111', '@budi_dua', 1000);
    expect(sent.status).toBe('PENDING');

    const andiBefore = store.getFriendBundle('NGB-AA111');
    const budiBefore = store.getFriendBundle('NGB-BB222');
    expect(andiBefore.friends).toHaveLength(0);
    expect(andiBefore.outgoingRequests.map((r) => r.userId)).toEqual(['NGB-BB222']);
    expect(budiBefore.friends).toHaveLength(0);
    expect(budiBefore.incomingRequests.map((r) => r.userId)).toEqual(['NGB-AA111']);

    // Decline removes pending request without adding to friends
    store.respondFriendRequest('NGB-BB222', 'NGB-AA111', false, 1100);
    expect(store.getFriendBundle('NGB-BB222').incomingRequests).toHaveLength(0);
    expect(store.getFriendBundle('NGB-AA111').outgoingRequests).toHaveLength(0);
    expect(store.getFriendBundle('NGB-AA111').friends).toHaveLength(0);

    // Send again & accept mutually -> both become confirmed friends
    store.sendFriendRequest('NGB-AA111', 'NGB-BB222', 1200);
    const accepted = store.respondFriendRequest('NGB-BB222', 'NGB-AA111', true, 1300);
    expect(accepted.accepted).toBe(true);

    const andiAfter = store.getFriendBundle('NGB-AA111');
    const budiAfter = store.getFriendBundle('NGB-BB222');
    expect(andiAfter.friends.map((f) => f.userId)).toEqual(['NGB-BB222']);
    expect(budiAfter.friends.map((f) => f.userId)).toEqual(['NGB-AA111']);
    expect(budiAfter.incomingRequests).toHaveLength(0);
    expect(andiAfter.outgoingRequests).toHaveLength(0);

    // Mutually remove friend clears both sides
    store.removeFriend('NGB-AA111', 'NGB-BB222');
    expect(store.getFriendBundle('NGB-AA111').friends).toHaveLength(0);
    expect(store.getFriendBundle('NGB-BB222').friends).toHaveLength(0);
  });

  it('locks admin server account listing & PIN reset strictly to configured Owner key and allowed Owner account', () => {
    const store = new AccountStore({
      persistToDisk: false,
      adminKey: 'rahasia-bang-putra-2026',
      adminUsers: ['NGB-OWN01', '@putra_owner'],
    });

    store.syncAccount({
      userId: 'NGB-OWN01',
      username: 'putra_owner',
      displayName: 'Bang Putra',
      avatarId: 'jawara',
      stats: { roundsPlayed: 10, pureWins: 5, rtCrowns: 2, buteCount: 0, bestRoundDelta: -50 },
    });
    store.syncAccount({
      userId: 'NGB-TMN02',
      username: 'teman_hilang',
      displayName: 'Mas Hazri',
      avatarId: 'beanie',
      stats: { roundsPlayed: 6, pureWins: 2, rtCrowns: 1, buteCount: 1, bestRoundDelta: -30 },
      pin: '1111',
    });

    // Reject wrong key
    expect(() =>
      store.adminListAccounts({ adminKey: 'salah', requesterUserId: 'NGB-OWN01' })
    ).toThrow(/tidak cocok/i);

    // Reject non-owner account even with valid key
    expect(() =>
      store.adminListAccounts({
        adminKey: 'rahasia-bang-putra-2026',
        requesterUserId: 'NGB-TMN02',
      })
    ).toThrow(/hanya akun Owner/i);

    // Owner succeeds -> lists accounts, produces valid NGB1: backup code & safe JSON
    const listed = store.adminListAccounts({
      adminKey: 'rahasia-bang-putra-2026',
      requesterUserId: 'NGB-OWN01',
      query: 'hazri',
    });
    expect(listed.totalAccounts).toBe(2);
    expect(listed.accounts).toHaveLength(1);
    expect(listed.accounts[0]?.userId).toBe('NGB-TMN02');
    expect(listed.accounts[0]?.backupCode.startsWith('NGB1:')).toBe(true);

    // Owner resets friend's PIN so friend can recover on a new device
    const resetRes = store.adminResetAccountPin({
      adminKey: 'rahasia-bang-putra-2026',
      requesterUserId: '@putra_owner',
      targetIdentifier: 'NGB-TMN02',
      newPin: '5678',
    });
    expect(resetRes.cleared).toBe(false);
    const recovered = store.recoverAccount({
      identifier: 'teman_hilang',
      method: 'PIN',
      secret: '5678',
    });
    expect(recovered.userId).toBe('NGB-TMN02');
  });
});
