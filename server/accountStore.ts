import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AdminAccountSummary, CloudProfilePayload } from '../src/network/protocol';
import {
  applyRoundToPeriodicStats,
  buildPeriodLeaderboardFromRecords,
  mergePeriodicStatsRecords,
  type LeaderboardPeriod,
  type LeaderboardResponsePayload,
  type PeriodicStatsRecord,
} from '../src/profile/leaderboard';
import {
  getProfileWinRate,
  isValidAvatarId,
  normalizeRecoveryAnswer,
  normalizeUserId,
  type AvatarId,
  type FriendEntry,
  type FriendRequestEntry,
  type ProfileStats,
} from '../src/profile/profileStore';

interface StoredAccountRecord {
  userId: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  bio: string;
  stats: ProfileStats;
  soloPeriodic?: PeriodicStatsRecord;
  onlinePeriodic?: PeriodicStatsRecord;
  friends: FriendEntry[];
  incomingFriendRequests?: FriendRequestEntry[];
  outgoingFriendRequests?: FriendRequestEntry[];
  pinHash?: string;
  recoveryQuestion?: string;
  recoveryAnswerHash?: string;
  updatedAt: number;
}

export interface AccountStoreOptions {
  dataDir?: string;
  persistToDisk?: boolean;
  adminKey?: string;
  adminUsers?: string[];
}

function hashSecret(userId: string, secret: string): string {
  return crypto.createHash('sha256').update(`${userId}:${secret}`).digest('hex');
}

function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 20);
}

function sanitizeStats(raw?: Partial<ProfileStats>): ProfileStats {
  return {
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
    bestRoundDelta:
      typeof raw?.bestRoundDelta === 'number' && Number.isFinite(raw.bestRoundDelta)
        ? raw.bestRoundDelta
        : null,
  };
}

export class AccountStore {
  private readonly accountsByUserId = new Map<string, StoredAccountRecord>();
  private readonly userIdByUsername = new Map<string, string>();
  private readonly filePath: string | null;
  private readonly adminKeyOverride?: string;
  private readonly adminUsersOverride?: string[];

  constructor(options: AccountStoreOptions = {}) {
    this.adminKeyOverride = options.adminKey;
    this.adminUsersOverride = options.adminUsers;
    const persist =
      options.persistToDisk ??
      (process.env.NODE_ENV !== 'test' && !process.env.VITEST);
    if (persist) {
      const dir =
        options.dataDir ??
        process.env.NGEBOK_DATA_DIR ??
        path.join(process.cwd(), 'data');
      this.filePath = path.join(dir, 'ngebok-accounts.json');
      this.loadFromDisk();
    } else {
      this.filePath = null;
    }
  }

  private loadFromDisk(): void {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as { accounts?: StoredAccountRecord[] };
      if (!Array.isArray(parsed.accounts)) return;
      for (const acc of parsed.accounts) {
        if (!acc?.userId || !acc?.username) continue;
        this.accountsByUserId.set(acc.userId, {
          ...acc,
          friends: Array.isArray(acc.friends) ? acc.friends : [],
          incomingFriendRequests: Array.isArray(acc.incomingFriendRequests)
            ? acc.incomingFriendRequests
            : [],
          outgoingFriendRequests: Array.isArray(acc.outgoingFriendRequests)
            ? acc.outgoingFriendRequests
            : [],
        });
        this.userIdByUsername.set(acc.username, acc.userId);
      }
    } catch {
      // Non-fatal: keep operating in memory
    }
  }

  private saveToDisk(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload = JSON.stringify({
        v: 1,
        accounts: Array.from(this.accountsByUserId.values()),
      });
      fs.writeFileSync(this.filePath, payload, 'utf8');
    } catch {
      // Non-fatal in read-only or ephemeral hosts
    }
  }

  private findRecord(identifier: string): StoredAccountRecord | null {
    const trimmed = identifier.trim();
    if (!trimmed) return null;
    const asUserId = normalizeUserId(trimmed);
    if (asUserId && this.accountsByUserId.has(asUserId)) {
      return this.accountsByUserId.get(asUserId) ?? null;
    }
    const asUsername = normalizeUsername(trimmed.replace(/^@/, ''));
    if (asUsername) {
      const uid = this.userIdByUsername.get(asUsername);
      if (uid) return this.accountsByUserId.get(uid) ?? null;
    }
    return null;
  }

  syncAccount(input: {
    userId: string;
    username: string;
    displayName: string;
    avatarId?: AvatarId;
    bio?: string;
    stats: ProfileStats;
    soloPeriodic?: PeriodicStatsRecord;
    friends?: FriendEntry[];
    pin?: string;
    clearPin?: boolean;
    recoveryQuestion?: string;
    recoveryAnswer?: string;
  }): void {
    const userId = normalizeUserId(input.userId);
    const username = normalizeUsername(input.username);
    if (!userId || username.length < 3) return;

    const existing = this.accountsByUserId.get(userId);
    const cleanPin = input.pin?.replace(/\D/g, '').slice(0, 6);
    const pinHash = input.clearPin
      ? undefined
      : cleanPin && cleanPin.length >= 4
        ? hashSecret(userId, cleanPin)
        : existing?.pinHash;

    const normAnswer = normalizeRecoveryAnswer(input.recoveryAnswer);
    const recoveryAnswerHash = normAnswer
      ? hashSecret(userId, normAnswer)
      : existing?.recoveryAnswerHash;
    const recoveryQuestion = normAnswer
      ? (input.recoveryQuestion?.trim().slice(0, 80) || existing?.recoveryQuestion)
      : existing?.recoveryQuestion;

    const incomingStats = sanitizeStats(input.stats);
    const mergedStats: ProfileStats =
      existing && existing.stats.roundsPlayed > incomingStats.roundsPlayed
        ? existing.stats
        : incomingStats;

    const preservedFriends = existing
      ? existing.friends
      : Array.isArray(input.friends)
        ? input.friends.slice(0, 100)
        : [];

    const record: StoredAccountRecord = {
      userId,
      username,
      displayName: input.displayName.replace(/\s+/g, ' ').trim().slice(0, 18) || username,
      avatarId: isValidAvatarId(input.avatarId) ? input.avatarId : 'cap',
      bio: (input.bio ?? '').trim().slice(0, 48),
      stats: mergedStats,
      soloPeriodic: mergePeriodicStatsRecords(existing?.soloPeriodic, input.soloPeriodic),
      onlinePeriodic: existing?.onlinePeriodic,
      friends: preservedFriends,
      incomingFriendRequests: existing?.incomingFriendRequests ?? [],
      outgoingFriendRequests: existing?.outgoingFriendRequests ?? [],
      pinHash,
      recoveryQuestion,
      recoveryAnswerHash,
      updatedAt: Date.now(),
    };

    if (existing && existing.username !== username) {
      this.userIdByUsername.delete(existing.username);
    }
    this.accountsByUserId.set(userId, record);
    this.userIdByUsername.set(username, userId);
    this.saveToDisk();
  }

  recordOnlineRoundOutcome(input: {
    userId: string;
    reason: 'PURE_WIN' | 'BUTE' | 'CARDS_LEFT' | 'STALEMATE';
    crownedRt?: boolean;
    delta: number;
    nowMs?: number;
  }): StoredAccountRecord | null {
    const userId = normalizeUserId(input.userId);
    if (!userId) return null;
    const existing = this.accountsByUserId.get(userId);
    if (!existing) return null;

    const prevBest = existing.stats.bestRoundDelta;
    const nextBest = prevBest === null ? input.delta : Math.min(prevBest, input.delta);
    const updated: StoredAccountRecord = {
      ...existing,
      stats: {
        roundsPlayed: existing.stats.roundsPlayed + 1,
        pureWins: existing.stats.pureWins + (input.reason === 'PURE_WIN' ? 1 : 0),
        rtCrowns: existing.stats.rtCrowns + (input.crownedRt ? 1 : 0),
        buteCount: existing.stats.buteCount + (input.reason === 'BUTE' ? 1 : 0),
        bestRoundDelta: nextBest,
      },
      onlinePeriodic: applyRoundToPeriodicStats(existing.onlinePeriodic, {
        reason: input.reason,
        crownedRt: input.crownedRt,
        nowMs: input.nowMs,
      }),
      updatedAt: input.nowMs ?? Date.now(),
    };

    this.accountsByUserId.set(userId, updated);
    this.saveToDisk();
    return updated;
  }

  getLeaderboard(
    period: LeaderboardPeriod,
    viewerUserId?: string,
    nowMs?: number
  ): LeaderboardResponsePayload {
    return buildPeriodLeaderboardFromRecords({
      accounts: Array.from(this.accountsByUserId.values()),
      period,
      viewerUserId,
      nowMs,
    });
  }

  getAllSyncedSnapshots(): StoredAccountRecord[] {
    return Array.from(this.accountsByUserId.values());
  }

  getPublicProfile(identifier: string): {
    userId: string;
    username: string;
    displayName: string;
    avatarId: AvatarId;
    bio: string;
    stats: ProfileStats;
    winRate: number;
    roundsPlayed: number;
  } | null {
    const rec = this.findRecord(identifier);
    if (!rec) return null;
    return {
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      avatarId: rec.avatarId,
      bio: rec.bio,
      stats: rec.stats,
      winRate: getProfileWinRate(rec.stats),
      roundsPlayed: rec.stats.roundsPlayed,
    };
  }

  checkRecoveryQuestion(identifier: string): {
    found: boolean;
    userId?: string;
    username?: string;
    displayName?: string;
    recoveryQuestion?: string;
    hasPin: boolean;
  } {
    const rec = this.findRecord(identifier);
    if (!rec) {
      return { found: false, hasPin: false };
    }
    return {
      found: true,
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      recoveryQuestion: rec.recoveryQuestion,
      hasPin: Boolean(rec.pinHash),
    };
  }

  recoverAccount(params: {
    identifier: string;
    method: 'PIN' | 'RECOVERY';
    secret: string;
    newPin?: string;
  }): CloudProfilePayload {
    const rec = this.findRecord(params.identifier);
    if (!rec) {
      throw new Error('Akun tidak ditemukan di server. Pastikan Username atau User ID benar.');
    }

    if (params.method === 'PIN') {
      if (!rec.pinHash) {
        throw new Error('Akun ini tidak memiliki PIN; gunakan Jawaban Pemulihan.');
      }
      const attempt = params.secret.trim();
      if (hashSecret(rec.userId, attempt) !== rec.pinHash) {
        throw new Error('PIN tidak cocok.');
      }
    } else {
      if (!rec.recoveryAnswerHash) {
        throw new Error('Akun ini belum mengatur Pertanyaan Pemulihan.');
      }
      const norm = normalizeRecoveryAnswer(params.secret);
      if (!norm || hashSecret(rec.userId, norm) !== rec.recoveryAnswerHash) {
        throw new Error('Jawaban pemulihan tidak cocok.');
      }
      if (params.newPin !== undefined) {
        const cleanNewPin = params.newPin.replace(/\D/g, '').slice(0, 6);
        rec.pinHash = cleanNewPin.length >= 4 ? hashSecret(rec.userId, cleanNewPin) : undefined;
        rec.updatedAt = Date.now();
        this.saveToDisk();
      }
    }

    return {
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      avatarId: rec.avatarId,
      bio: rec.bio,
      stats: rec.stats,
      soloPeriodic: rec.soloPeriodic,
      onlinePeriodic: rec.onlinePeriodic,
      friends: rec.friends,
      incomingFriendRequests: rec.incomingFriendRequests ?? [],
      outgoingFriendRequests: rec.outgoingFriendRequests ?? [],
      recoveryQuestion: rec.recoveryQuestion,
    };
  }

  private toFriendEntry(rec: StoredAccountRecord, addedAt: number): FriendEntry {
    return {
      userId: rec.userId,
      displayName: rec.displayName,
      username: rec.username,
      avatarId: rec.avatarId,
      winRate: getProfileWinRate(rec.stats),
      roundsPlayed: rec.stats.roundsPlayed,
      addedAt,
    };
  }

  private toFriendRequestEntry(
    rec: StoredAccountRecord,
    requestedAt: number
  ): FriendRequestEntry {
    return {
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      avatarId: rec.avatarId,
      winRate: getProfileWinRate(rec.stats),
      roundsPlayed: rec.stats.roundsPlayed,
      requestedAt,
    };
  }

  getFriendBundle(userId: string): {
    friends: FriendEntry[];
    incomingRequests: FriendRequestEntry[];
    outgoingRequests: FriendRequestEntry[];
  } {
    const rec = this.findRecord(userId);
    if (!rec) {
      return { friends: [], incomingRequests: [], outgoingRequests: [] };
    }

    const friends = rec.friends.map((f) => {
      const live = this.accountsByUserId.get(f.userId);
      return live ? this.toFriendEntry(live, f.addedAt) : f;
    });
    const incomingRequests = (rec.incomingFriendRequests ?? []).map((req) => {
      const live = this.accountsByUserId.get(req.userId);
      return live ? this.toFriendRequestEntry(live, req.requestedAt) : req;
    });
    const outgoingRequests = (rec.outgoingFriendRequests ?? []).map((req) => {
      const live = this.accountsByUserId.get(req.userId);
      return live ? this.toFriendRequestEntry(live, req.requestedAt) : req;
    });

    return { friends, incomingRequests, outgoingRequests };
  }

  sendFriendRequest(
    fromUserId: string,
    targetIdentifier: string,
    nowMs = Date.now()
  ): {
    status: 'PENDING' | 'ACCEPTED';
    senderUserId: string;
    targetUserId: string;
    targetDisplayName: string;
  } {
    const fromRec = this.findRecord(fromUserId);
    if (!fromRec) {
      throw new Error('Akunmu belum tersinkron ke server. Coba lagi sebentar.');
    }
    const targetRec = this.findRecord(targetIdentifier);
    if (!targetRec) {
      throw new Error(
        'Akun teman tidak ditemukan di server. Pastikan User ID / Username benar dan teman sudah login.'
      );
    }
    if (fromRec.userId === targetRec.userId) {
      throw new Error('Tidak bisa mengirim permintaan berteman ke akun sendiri.');
    }
    if (fromRec.friends.some((f) => f.userId === targetRec.userId)) {
      throw new Error(`Kamu sudah berteman dengan ${targetRec.displayName}.`);
    }

    // Smart auto-confirm: if target already asked to be friends, accept mutually at once!
    const reciprocalExists = (fromRec.incomingFriendRequests ?? []).some(
      (r) => r.userId === targetRec.userId
    );
    if (reciprocalExists) {
      this.respondFriendRequest(fromRec.userId, targetRec.userId, true, nowMs);
      return {
        status: 'ACCEPTED',
        senderUserId: fromRec.userId,
        targetUserId: targetRec.userId,
        targetDisplayName: targetRec.displayName,
      };
    }

    targetRec.incomingFriendRequests = [
      this.toFriendRequestEntry(fromRec, nowMs),
      ...(targetRec.incomingFriendRequests ?? []).filter(
        (r) => r.userId !== fromRec.userId
      ),
    ].slice(0, 100);

    fromRec.outgoingFriendRequests = [
      this.toFriendRequestEntry(targetRec, nowMs),
      ...(fromRec.outgoingFriendRequests ?? []).filter(
        (r) => r.userId !== targetRec.userId
      ),
    ].slice(0, 100);

    this.saveToDisk();
    return {
      status: 'PENDING',
      senderUserId: fromRec.userId,
      targetUserId: targetRec.userId,
      targetDisplayName: targetRec.displayName,
    };
  }

  respondFriendRequest(
    userId: string,
    requesterUserId: string,
    accept: boolean,
    nowMs = Date.now()
  ): {
    accepted: boolean;
    userId: string;
    requesterUserId: string;
    requesterDisplayName: string;
  } {
    const rec = this.findRecord(userId);
    if (!rec) {
      throw new Error('Akunmu belum tersinkron ke server.');
    }
    const reqRec = this.findRecord(requesterUserId);
    const normReqId = reqRec?.userId ?? normalizeUserId(requesterUserId);

    rec.incomingFriendRequests = (rec.incomingFriendRequests ?? []).filter(
      (r) => r.userId !== normReqId
    );
    if (reqRec) {
      reqRec.outgoingFriendRequests = (reqRec.outgoingFriendRequests ?? []).filter(
        (r) => r.userId !== rec.userId
      );
      reqRec.incomingFriendRequests = (reqRec.incomingFriendRequests ?? []).filter(
        (r) => r.userId !== rec.userId
      );
    }
    rec.outgoingFriendRequests = (rec.outgoingFriendRequests ?? []).filter(
      (r) => r.userId !== normReqId
    );

    if (accept) {
      if (!reqRec) {
        throw new Error('Akun pengirim permintaan sudah tidak tersedia.');
      }
      rec.friends = [
        this.toFriendEntry(reqRec, nowMs),
        ...rec.friends.filter((f) => f.userId !== reqRec.userId),
      ].slice(0, 100);
      reqRec.friends = [
        this.toFriendEntry(rec, nowMs),
        ...reqRec.friends.filter((f) => f.userId !== rec.userId),
      ].slice(0, 100);
    }

    this.saveToDisk();
    return {
      accepted: accept,
      userId: rec.userId,
      requesterUserId: reqRec?.userId ?? normReqId,
      requesterDisplayName: reqRec?.displayName ?? normReqId,
    };
  }

  cancelOutgoingFriendRequest(
    userId: string,
    targetUserId: string
  ): { userId: string; targetUserId: string } {
    const rec = this.findRecord(userId);
    if (!rec) {
      throw new Error('Akunmu belum tersinkron ke server.');
    }
    const targetRec = this.findRecord(targetUserId);
    const normTargetId = targetRec?.userId ?? normalizeUserId(targetUserId);

    rec.outgoingFriendRequests = (rec.outgoingFriendRequests ?? []).filter(
      (r) => r.userId !== normTargetId
    );
    if (targetRec) {
      targetRec.incomingFriendRequests = (targetRec.incomingFriendRequests ?? []).filter(
        (r) => r.userId !== rec.userId
      );
    }
    this.saveToDisk();
    return { userId: rec.userId, targetUserId: normTargetId };
  }

  removeFriend(
    userId: string,
    friendUserId: string
  ): { userId: string; friendUserId: string } {
    const rec = this.findRecord(userId);
    if (!rec) {
      throw new Error('Akunmu belum tersinkron ke server.');
    }
    const friendRec = this.findRecord(friendUserId);
    const normFriendId = friendRec?.userId ?? normalizeUserId(friendUserId);

    rec.friends = rec.friends.filter((f) => f.userId !== normFriendId);
    if (friendRec) {
      friendRec.friends = friendRec.friends.filter((f) => f.userId !== rec.userId);
    }
    this.saveToDisk();
    return { userId: rec.userId, friendUserId: normFriendId };
  }

  private assertAdminAccess(adminKey: string, requesterUserId?: string): void {
    const configuredKey = (
      this.adminKeyOverride ??
      process.env.NGEBOK_ADMIN_KEY ??
      ''
    ).trim();
    if (!configuredKey) {
      throw new Error(
        'Akses Owner belum diaktifkan di server. Atur NGEBOK_ADMIN_KEY di env server.'
      );
    }

    const attemptDigest = crypto.createHash('sha256').update(adminKey.trim()).digest();
    const expectedDigest = crypto.createHash('sha256').update(configuredKey).digest();
    if (!crypto.timingSafeEqual(attemptDigest, expectedDigest)) {
      throw new Error('Kunci Admin Server tidak cocok.');
    }

    const rawAllowed =
      this.adminUsersOverride ??
      (process.env.NGEBOK_ADMIN_USERS ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    if (rawAllowed.length > 0) {
      const reqTrimmed = (requesterUserId ?? '').trim();
      if (!reqTrimmed) {
        throw new Error('Masuk ke akun Owner terlebih dahulu untuk mengakses backup.');
      }
      const reqNormId = normalizeUserId(reqTrimmed);
      const reqRec = this.findRecord(reqTrimmed);
      const reqUsername = reqRec?.username ?? normalizeUsername(reqTrimmed.replace(/^@/, ''));
      const allowed = rawAllowed.some((entry) => {
        const entryId = normalizeUserId(entry);
        const entryUser = normalizeUsername(entry.replace(/^@/, ''));
        return (
          (entryId && (entryId === reqNormId || entryId === reqRec?.userId)) ||
          (entryUser && entryUser === reqUsername)
        );
      });
      if (!allowed) {
        throw new Error('Akses ditolak: hanya akun Owner terdaftar yang diizinkan.');
      }
    }
  }

  private encodeBackupCode(rec: StoredAccountRecord): string {
    const profilePayload = {
      id: `acc-srv-${rec.userId.toLowerCase()}`,
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      avatarId: rec.avatarId,
      bio: rec.bio,
      recoveryQuestion: rec.recoveryQuestion,
      createdAt: rec.updatedAt,
      stats: rec.stats,
      soloPeriodic: rec.soloPeriodic,
      onlinePeriodic: rec.onlinePeriodic,
      friends: rec.friends,
      incomingFriendRequests: rec.incomingFriendRequests ?? [],
      outgoingFriendRequests: rec.outgoingFriendRequests ?? [],
    };
    const json = JSON.stringify({ v: 1, profile: profilePayload });
    return `NGB1:${Buffer.from(json, 'utf8').toString('base64')}`;
  }

  adminListAccounts(params: {
    adminKey: string;
    requesterUserId?: string;
    query?: string;
    onlineUserIds?: ReadonlySet<string>;
  }): {
    totalAccounts: number;
    accounts: AdminAccountSummary[];
    rawExportJson: string;
  } {
    this.assertAdminAccess(params.adminKey, params.requesterUserId);

    const all = Array.from(this.accountsByUserId.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
    const q = (params.query ?? '').trim().toLowerCase();
    const filtered = q
      ? all.filter(
          (acc) =>
            acc.userId.toLowerCase().includes(q) ||
            acc.username.toLowerCase().includes(q) ||
            acc.displayName.toLowerCase().includes(q)
        )
      : all;

    const accounts: AdminAccountSummary[] = filtered.map((rec) => ({
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      avatarId: rec.avatarId,
      bio: rec.bio,
      stats: rec.stats,
      friendsCount: rec.friends.length,
      hasPin: Boolean(rec.pinHash),
      recoveryQuestion: rec.recoveryQuestion,
      updatedAt: rec.updatedAt,
      online: params.onlineUserIds?.has(rec.userId) ?? false,
      backupCode: this.encodeBackupCode(rec),
    }));

    const safeExport = all.map((rec) => ({
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      avatarId: rec.avatarId,
      bio: rec.bio,
      stats: rec.stats,
      soloPeriodic: rec.soloPeriodic,
      onlinePeriodic: rec.onlinePeriodic,
      friends: rec.friends,
      recoveryQuestion: rec.recoveryQuestion,
      updatedAt: rec.updatedAt,
      backupCode: this.encodeBackupCode(rec),
    }));

    return {
      totalAccounts: all.length,
      accounts,
      rawExportJson: JSON.stringify(
        { exportedAt: new Date().toISOString(), count: all.length, accounts: safeExport },
        null,
        2
      ),
    };
  }

  adminResetAccountPin(params: {
    adminKey: string;
    requesterUserId?: string;
    targetIdentifier: string;
    newPin?: string;
  }): { userId: string; username: string; displayName: string; cleared: boolean } {
    this.assertAdminAccess(params.adminKey, params.requesterUserId);
    const rec = this.findRecord(params.targetIdentifier);
    if (!rec) {
      throw new Error('Akun tujuan tidak ditemukan di server.');
    }

    const cleanPin = (params.newPin ?? '').replace(/\D/g, '').slice(0, 6);
    if (params.newPin !== undefined && params.newPin.trim().length > 0 && cleanPin.length < 4) {
      throw new Error('PIN baru harus 4–6 digit angka (atau kosongkan untuk hapus PIN).');
    }

    rec.pinHash = cleanPin.length >= 4 ? hashSecret(rec.userId, cleanPin) : undefined;
    rec.updatedAt = Date.now();
    this.saveToDisk();

    return {
      userId: rec.userId,
      username: rec.username,
      displayName: rec.displayName,
      cleared: !rec.pinHash,
    };
  }
}
