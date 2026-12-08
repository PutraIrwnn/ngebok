import type { RoundSummary } from '../engine/types';
import {
  applyRoundToPeriodicStats,
  mergePeriodicStatsRecords,
  type PeriodicStatsRecord,
} from './leaderboard';

export type AvatarId = 'cap' | 'batik' | 'hijab' | 'beanie' | 'kopi' | 'jawara';

export const AVATAR_OPTIONS: readonly { id: AvatarId; label: string }[] = [
  { id: 'cap', label: 'Topi Santai' },
  { id: 'batik', label: 'Batik Ronda' },
  { id: 'hijab', label: 'Hijab Ceria' },
  { id: 'beanie', label: 'Beanie Taktis' },
  { id: 'kopi', label: 'Juragan Kopi' },
  { id: 'jawara', label: 'Jawara Poh' },
] as const;

export interface ProfileStats {
  roundsPlayed: number;
  pureWins: number;
  rtCrowns: number;
  buteCount: number;
  bestRoundDelta: number | null;
}

export interface FriendEntry {
  userId: string;
  displayName: string;
  username?: string;
  avatarId: AvatarId;
  winRate?: number;
  roundsPlayed?: number;
  addedAt: number;
}

export interface FriendRequestEntry {
  userId: string;
  username?: string;
  displayName: string;
  avatarId: AvatarId;
  winRate?: number;
  roundsPlayed?: number;
  requestedAt: number;
}

export interface PlayerProfile {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarId: AvatarId;
  bio: string;
  pin?: string;
  recoveryQuestion?: string;
  recoveryAnswer?: string;
  createdAt: number;
  stats: ProfileStats;
  soloPeriodic?: PeriodicStatsRecord;
  onlinePeriodic?: PeriodicStatsRecord;
  friends: FriendEntry[];
  incomingFriendRequests?: FriendRequestEntry[];
  outgoingFriendRequests?: FriendRequestEntry[];
}

export const RECOVERY_QUESTIONS: readonly string[] = [
  'Apa makanan favoritmu?',
  'Apa nama panggilan kecil / hewan peliharaanmu?',
  'Di kota / kampung mana kamu tinggal?',
  'Siapa nama teman main kartu favoritmu?',
] as const;

export function normalizeRecoveryAnswer(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 48);
  return cleaned.length >= 2 ? cleaned : undefined;
}

export interface ProfileRegistryState {
  activeProfileId: string | null;
  profiles: PlayerProfile[];
}

const STORAGE_KEY = 'ngebok.profiles.v1';
const USER_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function isValidAvatarId(val: unknown): val is AvatarId {
  return (
    val === 'cap' ||
    val === 'batik' ||
    val === 'hijab' ||
    val === 'beanie' ||
    val === 'kopi' ||
    val === 'jawara'
  );
}

export function generateUserId(existingIds?: Set<string>): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    let suffix = '';
    for (let i = 0; i < 5; i++) {
      suffix += USER_ID_ALPHABET[Math.floor(Math.random() * USER_ID_ALPHABET.length)];
    }
    const candidate = `NGB-${suffix}`;
    if (!existingIds || !existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `NGB-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

export function normalizeUserId(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/^#/, '')
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('NGB-')) {
    return cleaned.slice(0, 12);
  }
  const bare = cleaned.replace(/-/g, '').slice(0, 8);
  return bare.length >= 4 ? `NGB-${bare}` : '';
}

export function getProfileWinRate(stats: ProfileStats): number {
  if (stats.roundsPlayed <= 0) return 0;
  return Math.round((stats.pureWins / stats.roundsPlayed) * 100);
}

export function getWinRateTier(winRate: number, roundsPlayed: number): string {
  if (roundsPlayed === 0) return 'Pendatang Baru';
  if (winRate >= 65 && roundsPlayed >= 5) return 'Legenda Pos Ronda';
  if (winRate >= 45) return 'Jawara Meja';
  if (winRate >= 25) return 'Pemain Andalan';
  return 'Warga Santai';
}

function defaultStats(): ProfileStats {
  return {
    roundsPlayed: 0,
    pureWins: 0,
    rtCrowns: 0,
    buteCount: 0,
    bestRoundDelta: null,
  };
}

function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 20);
}

function sanitizeDisplayName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 18);
}

function sanitizePin(raw?: string): string | undefined {
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, '').slice(0, 6);
  return digits.length >= 4 ? digits : undefined;
}

function normalizeFriendEntry(raw: unknown): FriendEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const userId = typeof obj.userId === 'string' ? normalizeUserId(obj.userId) : '';
  const displayName =
    typeof obj.displayName === 'string' ? sanitizeDisplayName(obj.displayName) : '';
  if (!userId || !displayName) return null;
  return {
    userId,
    displayName,
    username: typeof obj.username === 'string' ? normalizeUsername(obj.username) : undefined,
    avatarId: isValidAvatarId(obj.avatarId) ? obj.avatarId : 'cap',
    winRate:
      typeof obj.winRate === 'number' && Number.isFinite(obj.winRate)
        ? Math.max(0, Math.min(100, Math.round(obj.winRate)))
        : undefined,
    roundsPlayed:
      typeof obj.roundsPlayed === 'number' && obj.roundsPlayed >= 0
        ? Math.floor(obj.roundsPlayed)
        : undefined,
    addedAt: typeof obj.addedAt === 'number' ? obj.addedAt : Date.now(),
  };
}

function normalizeFriendRequestEntry(raw: unknown): FriendRequestEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const userId = typeof obj.userId === 'string' ? normalizeUserId(obj.userId) : '';
  if (!userId) return null;
  const displayName =
    typeof obj.displayName === 'string' && sanitizeDisplayName(obj.displayName)
      ? sanitizeDisplayName(obj.displayName)
      : userId;
  return {
    userId,
    username:
      typeof obj.username === 'string' && normalizeUsername(obj.username)
        ? normalizeUsername(obj.username)
        : undefined,
    displayName,
    avatarId: isValidAvatarId(obj.avatarId) ? obj.avatarId : 'cap',
    winRate:
      typeof obj.winRate === 'number' && Number.isFinite(obj.winRate)
        ? Math.max(0, Math.min(100, Math.round(obj.winRate)))
        : undefined,
    roundsPlayed:
      typeof obj.roundsPlayed === 'number' && obj.roundsPlayed >= 0
        ? Math.floor(obj.roundsPlayed)
        : undefined,
    requestedAt: typeof obj.requestedAt === 'number' ? obj.requestedAt : Date.now(),
  };
}

function normalizeProfile(raw: unknown, seenUserIds: Set<string>): PlayerProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id : null;
  const username = typeof obj.username === 'string' ? normalizeUsername(obj.username) : '';
  const displayName =
    typeof obj.displayName === 'string' ? sanitizeDisplayName(obj.displayName) : '';
  if (!id || username.length < 3 || !displayName) return null;

  let userId = typeof obj.userId === 'string' ? normalizeUserId(obj.userId) : '';
  if (!userId || seenUserIds.has(userId)) {
    userId = generateUserId(seenUserIds);
  }
  seenUserIds.add(userId);

  const statsObj = (obj.stats && typeof obj.stats === 'object' ? obj.stats : {}) as Record<
    string,
    unknown
  >;

  const friends = Array.isArray(obj.friends)
    ? obj.friends
        .map(normalizeFriendEntry)
        .filter((f): f is FriendEntry => f !== null && f.userId !== userId)
    : [];

  const incomingFriendRequests = Array.isArray(obj.incomingFriendRequests)
    ? obj.incomingFriendRequests
        .map(normalizeFriendRequestEntry)
        .filter((f): f is FriendRequestEntry => f !== null && f.userId !== userId)
    : [];

  const outgoingFriendRequests = Array.isArray(obj.outgoingFriendRequests)
    ? obj.outgoingFriendRequests
        .map(normalizeFriendRequestEntry)
        .filter((f): f is FriendRequestEntry => f !== null && f.userId !== userId)
    : [];

  return {
    id,
    userId,
    username,
    displayName,
    avatarId: isValidAvatarId(obj.avatarId) ? obj.avatarId : 'cap',
    bio: typeof obj.bio === 'string' ? obj.bio.trim().slice(0, 48) : '',
    pin: typeof obj.pin === 'string' ? sanitizePin(obj.pin) : undefined,
    recoveryQuestion:
      typeof obj.recoveryQuestion === 'string' && obj.recoveryQuestion.trim()
        ? obj.recoveryQuestion.trim().slice(0, 80)
        : undefined,
    recoveryAnswer:
      typeof obj.recoveryAnswer === 'string'
        ? normalizeRecoveryAnswer(obj.recoveryAnswer)
        : undefined,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    stats: {
      roundsPlayed:
        typeof statsObj.roundsPlayed === 'number' && statsObj.roundsPlayed >= 0
          ? Math.floor(statsObj.roundsPlayed)
          : 0,
      pureWins:
        typeof statsObj.pureWins === 'number' && statsObj.pureWins >= 0
          ? Math.floor(statsObj.pureWins)
          : 0,
      rtCrowns:
        typeof statsObj.rtCrowns === 'number' && statsObj.rtCrowns >= 0
          ? Math.floor(statsObj.rtCrowns)
          : 0,
      buteCount:
        typeof statsObj.buteCount === 'number' && statsObj.buteCount >= 0
          ? Math.floor(statsObj.buteCount)
          : 0,
      bestRoundDelta:
        typeof statsObj.bestRoundDelta === 'number' && Number.isFinite(statsObj.bestRoundDelta)
          ? statsObj.bestRoundDelta
          : null,
    },
    soloPeriodic:
      obj.soloPeriodic && typeof obj.soloPeriodic === 'object'
        ? mergePeriodicStatsRecords(undefined, obj.soloPeriodic as PeriodicStatsRecord)
        : undefined,
    onlinePeriodic:
      obj.onlinePeriodic && typeof obj.onlinePeriodic === 'object'
        ? mergePeriodicStatsRecords(undefined, obj.onlinePeriodic as PeriodicStatsRecord)
        : undefined,
    friends,
    incomingFriendRequests,
    outgoingFriendRequests,
  };
}

export function loadProfileState(): ProfileRegistryState {
  if (typeof window === 'undefined') {
    return { activeProfileId: null, profiles: [] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { activeProfileId: null, profiles: [] };
    const parsed = JSON.parse(raw) as {
      activeProfileId?: unknown;
      profiles?: unknown[];
    };
    const seenUserIds = new Set<string>();
    const profiles = Array.isArray(parsed.profiles)
      ? parsed.profiles
          .map((item) => normalizeProfile(item, seenUserIds))
          .filter((p): p is PlayerProfile => p !== null)
      : [];
    const activeId =
      typeof parsed.activeProfileId === 'string' &&
      profiles.some((p) => p.id === parsed.activeProfileId)
        ? parsed.activeProfileId
        : null;
    return { activeProfileId: activeId, profiles };
  } catch {
    return { activeProfileId: null, profiles: [] };
  }
}

export function saveProfileState(state: ProfileRegistryState): ProfileRegistryState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return state;
}

export function getActiveProfile(state: ProfileRegistryState): PlayerProfile | null {
  if (!state.activeProfileId) return null;
  return state.profiles.find((p) => p.id === state.activeProfileId) ?? null;
}

export function createAccount(
  state: ProfileRegistryState,
  input: {
    username: string;
    displayName: string;
    avatarId: AvatarId;
    bio?: string;
    pin?: string;
    recoveryQuestion?: string;
    recoveryAnswer?: string;
  }
): { nextState: ProfileRegistryState; profile: PlayerProfile } {
  const username = normalizeUsername(input.username);
  if (username.length < 3) {
    throw new Error('Username minimal 3 karakter (huruf/angka/underscore).');
  }
  if (state.profiles.some((p) => p.username === username)) {
    throw new Error(`Username "@${username}" sudah terdaftar di perangkat ini.`);
  }
  const displayName = sanitizeDisplayName(input.displayName) || username;
  if (input.pin && input.pin.trim().length > 0 && !sanitizePin(input.pin)) {
    throw new Error('PIN opsional harus 4–6 digit angka.');
  }
  const cleanAnswer = normalizeRecoveryAnswer(input.recoveryAnswer);
  if (input.recoveryAnswer && input.recoveryAnswer.trim().length > 0 && !cleanAnswer) {
    throw new Error('Jawaban pemulihan minimal 2 karakter.');
  }

  const existingUserIds = new Set(state.profiles.map((p) => p.userId));
  const profile: PlayerProfile = {
    id: `acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    userId: generateUserId(existingUserIds),
    username,
    displayName,
    avatarId: input.avatarId,
    bio: (input.bio ?? '').trim().slice(0, 48) || 'Warga Pos Ronda Ngebok',
    pin: sanitizePin(input.pin),
    recoveryQuestion: cleanAnswer
      ? (input.recoveryQuestion?.trim().slice(0, 80) || RECOVERY_QUESTIONS[0]!)
      : undefined,
    recoveryAnswer: cleanAnswer,
    createdAt: Date.now(),
    stats: defaultStats(),
    friends: [],
  };

  const nextState = saveProfileState({
    activeProfileId: profile.id,
    profiles: [profile, ...state.profiles],
  });
  return { nextState, profile };
}

export function loginAccount(
  state: ProfileRegistryState,
  profileId: string,
  pinAttempt?: string
): ProfileRegistryState {
  const target = state.profiles.find((p) => p.id === profileId);
  if (!target) {
    throw new Error('Akun tidak ditemukan.');
  }
  if (target.pin && target.pin !== (pinAttempt ?? '').trim()) {
    throw new Error('PIN akun tidak cocok.');
  }
  return saveProfileState({
    ...state,
    activeProfileId: target.id,
  });
}

export function resetPinWithRecovery(
  state: ProfileRegistryState,
  profileId: string,
  answerAttempt: string,
  newPin?: string
): ProfileRegistryState {
  const target = state.profiles.find((p) => p.id === profileId);
  if (!target) {
    throw new Error('Akun tidak ditemukan.');
  }
  if (!target.recoveryAnswer) {
    throw new Error('Akun ini belum mengatur Pertanyaan Pemulihan.');
  }
  const normalizedAttempt = normalizeRecoveryAnswer(answerAttempt);
  if (!normalizedAttempt || normalizedAttempt !== target.recoveryAnswer) {
    throw new Error('Jawaban pemulihan tidak cocok.');
  }
  if (newPin && newPin.trim().length > 0 && !sanitizePin(newPin)) {
    throw new Error('PIN baru harus 4–6 digit angka (atau kosongkan untuk hapus PIN).');
  }
  const cleanNewPin = newPin && newPin.trim().length > 0 ? sanitizePin(newPin) : undefined;
  const profiles = state.profiles.map((p) =>
    p.id === profileId ? { ...p, pin: cleanNewPin } : p
  );
  return saveProfileState({
    activeProfileId: target.id,
    profiles,
  });
}

export function logoutToGuest(state: ProfileRegistryState): ProfileRegistryState {
  return saveProfileState({
    ...state,
    activeProfileId: null,
  });
}

export function updateActiveProfile(
  state: ProfileRegistryState,
  patch: {
    displayName?: string;
    avatarId?: AvatarId;
    bio?: string;
    pin?: string;
    clearPin?: boolean;
    recoveryQuestion?: string;
    recoveryAnswer?: string;
  }
): ProfileRegistryState {
  if (!state.activeProfileId) return state;
  if (patch.pin && patch.pin.trim().length > 0 && !sanitizePin(patch.pin)) {
    throw new Error('PIN harus 4–6 digit angka.');
  }
  const profiles = state.profiles.map((p) => {
    if (p.id !== state.activeProfileId) return p;
    const nextName =
      patch.displayName !== undefined
        ? sanitizeDisplayName(patch.displayName) || p.displayName
        : p.displayName;
    const nextPin = patch.clearPin
      ? undefined
      : patch.pin && patch.pin.trim().length > 0
        ? sanitizePin(patch.pin)
        : p.pin;
    const nextAnswer =
      patch.recoveryAnswer !== undefined && patch.recoveryAnswer.trim().length > 0
        ? normalizeRecoveryAnswer(patch.recoveryAnswer)
        : p.recoveryAnswer;
    return {
      ...p,
      displayName: nextName,
      avatarId: patch.avatarId ?? p.avatarId,
      bio: patch.bio !== undefined ? patch.bio.trim().slice(0, 48) : p.bio,
      pin: nextPin,
      recoveryQuestion:
        patch.recoveryQuestion && nextAnswer
          ? patch.recoveryQuestion.trim().slice(0, 80)
          : p.recoveryQuestion,
      recoveryAnswer: nextAnswer,
    };
  });
  return saveProfileState({ ...state, profiles });
}

export function mergeRecoveredServerProfile(
  state: ProfileRegistryState,
  recovered: {
    userId: string;
    username: string;
    displayName: string;
    avatarId: AvatarId;
    bio: string;
    stats: ProfileStats;
    friends: FriendEntry[];
    incomingFriendRequests?: FriendRequestEntry[];
    outgoingFriendRequests?: FriendRequestEntry[];
    recoveryQuestion?: string;
    soloPeriodic?: PeriodicStatsRecord;
    onlinePeriodic?: PeriodicStatsRecord;
    newPin?: string;
    recoveryAnswer?: string;
  }
): { nextState: ProfileRegistryState; profile: PlayerProfile } {
  const existing = state.profiles.find(
    (p) => p.userId === recovered.userId || p.username === recovered.username
  );
  const profile: PlayerProfile = {
    id:
      existing?.id ??
      `acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    userId: recovered.userId,
    username: recovered.username,
    displayName: sanitizeDisplayName(recovered.displayName) || recovered.username,
    avatarId: isValidAvatarId(recovered.avatarId) ? recovered.avatarId : 'cap',
    bio: recovered.bio || existing?.bio || 'Warga Pos Ronda Ngebok',
    pin:
      recovered.newPin !== undefined
        ? sanitizePin(recovered.newPin)
        : existing?.pin,
    recoveryQuestion: recovered.recoveryQuestion ?? existing?.recoveryQuestion,
    recoveryAnswer: recovered.recoveryAnswer
      ? normalizeRecoveryAnswer(recovered.recoveryAnswer)
      : existing?.recoveryAnswer,
    createdAt: existing?.createdAt ?? Date.now(),
    stats: recovered.stats,
    soloPeriodic: mergePeriodicStatsRecords(existing?.soloPeriodic, recovered.soloPeriodic),
    onlinePeriodic: mergePeriodicStatsRecords(existing?.onlinePeriodic, recovered.onlinePeriodic),
    friends: recovered.friends,
    incomingFriendRequests: recovered.incomingFriendRequests ?? [],
    outgoingFriendRequests: recovered.outgoingFriendRequests ?? [],
  };

  const nextProfiles = existing
    ? state.profiles.map((p) => (p.id === existing.id ? profile : p))
    : [profile, ...state.profiles];

  const nextState = saveProfileState({
    activeProfileId: profile.id,
    profiles: nextProfiles,
  });
  return { nextState, profile };
}

export function downloadProfileBackupCard(profile: PlayerProfile): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const code = exportProfileCode(profile);
  const content = [
    '=== KARTU AKUN NGEBOK ===',
    `Nama Meja : ${profile.displayName}`,
    `Username  : @${profile.username}`,
    `User ID   : ${profile.userId}`,
    `Winrate   : ${getProfileWinRate(profile.stats)}% (${profile.stats.pureWins}/${profile.stats.roundsPlayed} ronde)`,
    profile.recoveryQuestion
      ? `Pertanyaan Pemulihan : ${profile.recoveryQuestion}`
      : 'Pertanyaan Pemulihan : (Belum diatur)',
    '',
    'Kode Backup (tempel di menu Akun -> Import Akun jika pindah HP):',
    code,
    '',
  ].join('\n');

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ngebok-akun-${profile.username}-${profile.userId}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function deleteAccount(
  state: ProfileRegistryState,
  profileId: string
): ProfileRegistryState {
  const remaining = state.profiles.filter((p) => p.id !== profileId);
  const activeProfileId =
    state.activeProfileId === profileId ? null : state.activeProfileId;
  return saveProfileState({ activeProfileId, profiles: remaining });
}

export function addFriendToActiveProfile(
  state: ProfileRegistryState,
  input: {
    userId: string;
    displayName?: string;
    username?: string;
    avatarId?: AvatarId;
    winRate?: number;
    roundsPlayed?: number;
  }
): ProfileRegistryState {
  const active = getActiveProfile(state);
  if (!active) {
    throw new Error('Masuk atau buat akun terlebih dahulu untuk menambahkan teman.');
  }
  const normalizedId = normalizeUserId(input.userId);
  if (!normalizedId) {
    throw new Error('Masukkan User ID teman yang valid (contoh: NGB-7K4M2).');
  }
  if (normalizedId === active.userId) {
    throw new Error('Tidak bisa menambahkan User ID milikmu sendiri.');
  }

  const cleanName = sanitizeDisplayName(input.displayName ?? '') || normalizedId;
  const newFriend: FriendEntry = {
    userId: normalizedId,
    displayName: cleanName,
    username: input.username ? normalizeUsername(input.username) : undefined,
    avatarId: isValidAvatarId(input.avatarId) ? input.avatarId : 'cap',
    winRate:
      typeof input.winRate === 'number' && Number.isFinite(input.winRate)
        ? Math.max(0, Math.min(100, Math.round(input.winRate)))
        : undefined,
    roundsPlayed:
      typeof input.roundsPlayed === 'number' && input.roundsPlayed >= 0
        ? Math.floor(input.roundsPlayed)
        : undefined,
    addedAt: Date.now(),
  };

  const profiles = state.profiles.map((p) => {
    if (p.id !== active.id) return p;
    const existingIdx = p.friends.findIndex((f) => f.userId === normalizedId);
    const nextFriends =
      existingIdx >= 0
        ? p.friends.map((f, idx) =>
            idx === existingIdx
              ? {
                  ...f,
                  displayName: newFriend.displayName,
                  username: newFriend.username ?? f.username,
                  avatarId: input.avatarId ? newFriend.avatarId : f.avatarId,
                  winRate: newFriend.winRate ?? f.winRate,
                  roundsPlayed: newFriend.roundsPlayed ?? f.roundsPlayed,
                }
              : f
          )
        : [newFriend, ...p.friends];
    return { ...p, friends: nextFriends };
  });

  return saveProfileState({ ...state, profiles });
}

export function removeFriendFromActiveProfile(
  state: ProfileRegistryState,
  friendUserId: string
): ProfileRegistryState {
  const active = getActiveProfile(state);
  if (!active) return state;
  const normalizedId = normalizeUserId(friendUserId);
  const profiles = state.profiles.map((p) =>
    p.id === active.id
      ? { ...p, friends: p.friends.filter((f) => f.userId !== normalizedId) }
      : p
  );
  return saveProfileState({ ...state, profiles });
}

export function syncFriendsSnapshot(
  state: ProfileRegistryState,
  updates: readonly {
    userId: string;
    displayName: string;
    username?: string;
    avatarId: AvatarId;
    winRate: number;
    roundsPlayed: number;
  }[]
): ProfileRegistryState {
  const active = getActiveProfile(state);
  if (!active || updates.length === 0) return state;
  const byId = new Map(updates.map((u) => [normalizeUserId(u.userId), u]));
  let changed = false;
  const profiles = state.profiles.map((p) => {
    if (p.id !== active.id) return p;
    const nextFriends = p.friends.map((f) => {
      const live = byId.get(f.userId);
      if (!live) return f;
      const nextDisplayName = sanitizeDisplayName(live.displayName) || f.displayName;
      const nextUsername = live.username ?? f.username;
      const nextAvatarId = isValidAvatarId(live.avatarId) ? live.avatarId : f.avatarId;
      if (
        f.displayName === nextDisplayName &&
        f.username === nextUsername &&
        f.avatarId === nextAvatarId &&
        f.winRate === live.winRate &&
        f.roundsPlayed === live.roundsPlayed
      ) {
        return f;
      }
      changed = true;
      return {
        ...f,
        displayName: nextDisplayName,
        username: nextUsername,
        avatarId: nextAvatarId,
        winRate: live.winRate,
        roundsPlayed: live.roundsPlayed,
      };
    });
    return changed ? { ...p, friends: nextFriends } : p;
  });
  return changed ? saveProfileState({ ...state, profiles }) : state;
}

export function applyServerFriendState(
  state: ProfileRegistryState,
  userId: string,
  payload: {
    friends: FriendEntry[];
    incomingRequests: FriendRequestEntry[];
    outgoingRequests: FriendRequestEntry[];
  }
): ProfileRegistryState {
  const normId = normalizeUserId(userId);
  if (!normId) return state;
  let changed = false;
  const profiles = state.profiles.map((p) => {
    if (p.userId !== normId) return p;
    const sameFriends = JSON.stringify(p.friends) === JSON.stringify(payload.friends);
    const sameIncoming =
      JSON.stringify(p.incomingFriendRequests ?? []) ===
      JSON.stringify(payload.incomingRequests ?? []);
    const sameOutgoing =
      JSON.stringify(p.outgoingFriendRequests ?? []) ===
      JSON.stringify(payload.outgoingRequests ?? []);
    if (sameFriends && sameIncoming && sameOutgoing) {
      return p;
    }
    changed = true;
    return {
      ...p,
      friends: payload.friends,
      incomingFriendRequests: payload.incomingRequests,
      outgoingFriendRequests: payload.outgoingRequests,
    };
  });
  return changed ? saveProfileState({ ...state, profiles }) : state;
}

export function buildFriendInviteUrl(profile: PlayerProfile, origin?: string): string {
  const base =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://ngebok.ptradev.my.id');
  const params = new URLSearchParams({
    addfriend: profile.userId,
    name: profile.displayName,
    av: profile.avatarId,
    wr: String(getProfileWinRate(profile.stats)),
    rp: String(profile.stats.roundsPlayed),
  });
  return `${base}/?${params.toString()}`;
}

export function parseFriendInput(raw: string): {
  userId: string;
  username?: string;
  displayName?: string;
  avatarId?: AvatarId;
  winRate?: number;
  roundsPlayed?: number;
} {
  const trimmed = raw.trim();
  if (trimmed.includes('addfriend=')) {
    try {
      const queryPart = trimmed.includes('?') ? trimmed.split('?')[1]! : trimmed;
      const params = new URLSearchParams(queryPart);
      const userId = normalizeUserId(params.get('addfriend') ?? '');
      const avRaw = params.get('av');
      const wrRaw = Number(params.get('wr'));
      const rpRaw = Number(params.get('rp'));
      return {
        userId,
        displayName: params.get('name') ?? undefined,
        avatarId: isValidAvatarId(avRaw) ? avRaw : undefined,
        winRate: Number.isFinite(wrRaw) ? wrRaw : undefined,
        roundsPlayed: Number.isFinite(rpRaw) ? rpRaw : undefined,
      };
    } catch {
      // Fallback to raw ID parsing
    }
  }
  const normalizedId = normalizeUserId(trimmed);
  if (normalizedId) {
    return { userId: normalizedId };
  }
  const cleanUsername = normalizeUsername(trimmed.replace(/^@/, ''));
  return {
    userId: '',
    username: cleanUsername.length >= 3 ? cleanUsername : undefined,
  };
}

export function recordRoundOutcomeForActiveProfile(
  state: ProfileRegistryState,
  summary: RoundSummary,
  myPlayerId: string,
  mode: 'SOLO' | 'ONLINE' = 'SOLO',
  nowMs: number = Date.now()
): ProfileRegistryState {
  if (!state.activeProfileId) return state;
  const entry = summary.scores.find((s) => s.playerId === myPlayerId);
  if (!entry) return state;

  const crownedMe = summary.newlyCrownedRt?.playerId === myPlayerId;
  const profiles = state.profiles.map((p) => {
    if (p.id !== state.activeProfileId) return p;
    const prevBest = p.stats.bestRoundDelta;
    const nextBest =
      prevBest === null ? entry.delta : Math.min(prevBest, entry.delta);
    const periodicPatch = {
      reason: entry.reason,
      crownedRt: crownedMe,
      nowMs,
    };
    return {
      ...p,
      stats: {
        roundsPlayed: p.stats.roundsPlayed + 1,
        pureWins: p.stats.pureWins + (entry.reason === 'PURE_WIN' ? 1 : 0),
        rtCrowns: p.stats.rtCrowns + (crownedMe ? 1 : 0),
        buteCount: p.stats.buteCount + (entry.reason === 'BUTE' ? 1 : 0),
        bestRoundDelta: nextBest,
      },
      soloPeriodic:
        mode === 'SOLO'
          ? applyRoundToPeriodicStats(p.soloPeriodic, periodicPatch)
          : p.soloPeriodic,
      onlinePeriodic:
        mode === 'ONLINE'
          ? applyRoundToPeriodicStats(p.onlinePeriodic, periodicPatch)
          : p.onlinePeriodic,
    };
  });
  return saveProfileState({ ...state, profiles });
}

export function exportProfileCode(profile: PlayerProfile): string {
  const payload = JSON.stringify({ v: 1, profile });
  const bytes = new TextEncoder().encode(payload);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `NGB1:${btoa(bin)}`;
}

export function importProfileCode(
  state: ProfileRegistryState,
  code: string
): { nextState: ProfileRegistryState; profile: PlayerProfile } {
  const trimmed = code.trim();
  if (!trimmed.startsWith('NGB1:')) {
    throw new Error('Format kode akun tidak valid (harus diawali NGB1:).');
  }
  let parsedProfile: PlayerProfile | null = null;
  try {
    const b64 = trimmed.slice(5);
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes)) as {
      v?: number;
      profile?: unknown;
    };
    const seen = new Set(state.profiles.map((p) => p.userId));
    parsedProfile = normalizeProfile(json.profile, seen);
  } catch {
    throw new Error('Kode akun rusak atau tidak dapat dibaca.');
  }
  if (!parsedProfile) {
    throw new Error('Data akun di dalam kode tidak valid.');
  }

  const existingIdx = state.profiles.findIndex(
    (p) => p.username === parsedProfile!.username
  );
  const nextProfiles =
    existingIdx >= 0
      ? state.profiles.map((p, idx) => (idx === existingIdx ? parsedProfile! : p))
      : [parsedProfile, ...state.profiles];

  const nextState = saveProfileState({
    activeProfileId: parsedProfile.id,
    profiles: nextProfiles,
  });
  return { nextState, profile: parsedProfile };
}
