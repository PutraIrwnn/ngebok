import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  Eye,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  PlusCircle,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminAccountSummary,
  PublicPlayerDirectoryEntry,
} from '../network/protocol';
import type { WsConnectionStatus } from '../network/multiplayerClient';
import {
  AVATAR_OPTIONS,
  RECOVERY_QUESTIONS,
  buildFriendInviteUrl,
  downloadProfileBackupCard,
  exportProfileCode,
  getProfileWinRate,
  getWinRateTier,
  parseFriendInput,
  type AvatarId,
  type PlayerProfile,
  type ProfileRegistryState,
} from '../profile/profileStore';
import type { InspectablePlayerTarget } from './FriendProfileModal';
import { PlayerAvatar } from './PlayerAvatar';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profileState: ProfileRegistryState;
  activeProfile: PlayerProfile | null;
  wsStatus?: WsConnectionStatus;
  onlineLobbyRoomCode?: string | null;
  friendLiveMap?: ReadonlyMap<string, PublicPlayerDirectoryEntry>;
  requestedTab?: {
    tab: 'ACCOUNT' | 'FRIENDS' | 'CREATE' | 'SWITCH';
    nonce: number;
  } | null;
  prefillFriendInput?: {
    value: string;
    nonce: number;
  } | null;
  onCreateAccount: (input: {
    username: string;
    displayName: string;
    avatarId: AvatarId;
    bio?: string;
    pin?: string;
    recoveryQuestion?: string;
    recoveryAnswer?: string;
  }) => void;
  onLoginAccount: (profileId: string, pinAttempt?: string) => void;
  onLogoutAccount: () => void;
  onUpdateProfile: (patch: {
    displayName?: string;
    avatarId?: AvatarId;
    bio?: string;
    pin?: string;
    clearPin?: boolean;
    recoveryQuestion?: string;
    recoveryAnswer?: string;
  }) => void;
  onResetLocalPin: (profileId: string, answerAttempt: string, newPin?: string) => void;
  onCheckServerRecovery?: (identifier: string) => Promise<{
    found: boolean;
    userId?: string;
    username?: string;
    displayName?: string;
    recoveryQuestion?: string;
    hasPin: boolean;
  }>;
  onRecoverServerAccount?: (params: {
    identifier: string;
    method: 'PIN' | 'RECOVERY';
    secret: string;
    newPin?: string;
  }) => Promise<void>;
  onDeleteAccount: (profileId: string) => void;
  onImportCode: (code: string) => void;
  onSendFriendRequest: (targetIdentifier: string) => Promise<string>;
  onRespondFriendRequest: (requesterUserId: string, accept: boolean) => Promise<string>;
  onCancelFriendRequest: (targetUserId: string) => Promise<string>;
  onRemoveFriend: (userId: string) => void;
  onRefreshFriendsStatus?: () => void;
  onInviteFriend?: (targetUserId: string) => void;
  onJoinFriendRoom?: (roomCode: string) => void;
  onViewPlayerProfile?: (target: InspectablePlayerTarget) => void;
  onAdminListAccounts?: (
    adminKey: string,
    query?: string
  ) => Promise<{
    totalAccounts: number;
    accounts: AdminAccountSummary[];
    rawExportJson: string;
  }>;
  onAdminResetPin?: (
    adminKey: string,
    targetIdentifier: string,
    newPin?: string
  ) => Promise<{ userId: string; username: string; displayName: string; cleared: boolean }>;
}

export function ProfileModal({
  isOpen,
  onClose,
  profileState,
  activeProfile,
  wsStatus = 'DISCONNECTED',
  onlineLobbyRoomCode = null,
  friendLiveMap,
  requestedTab = null,
  prefillFriendInput = null,
  onCreateAccount,
  onLoginAccount,
  onLogoutAccount,
  onUpdateProfile,
  onResetLocalPin,
  onCheckServerRecovery,
  onRecoverServerAccount,
  onDeleteAccount,
  onImportCode,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onRefreshFriendsStatus,
  onInviteFriend,
  onJoinFriendRoom,
  onViewPlayerProfile,
  onAdminListAccounts,
  onAdminResetPin,
}: ProfileModalProps) {
  const [tab, setTab] = useState<'ACCOUNT' | 'FRIENDS' | 'CREATE' | 'SWITCH'>(() =>
    requestedTab?.tab
      ? requestedTab.tab
      : activeProfile
        ? 'ACCOUNT'
        : profileState.profiles.length > 0
          ? 'SWITCH'
          : 'CREATE'
  );
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [pin, setPin] = useState('');
  const [createRecoveryQuestion, setCreateRecoveryQuestion] = useState<string>(
    RECOVERY_QUESTIONS[0] ?? ''
  );
  const [createRecoveryAnswer, setCreateRecoveryAnswer] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>('cap');

  const [editName, setEditName] = useState(activeProfile?.displayName ?? '');
  const [editBio, setEditBio] = useState(activeProfile?.bio ?? '');
  const [editAvatar, setEditAvatar] = useState<AvatarId>(activeProfile?.avatarId ?? 'cap');
  const [editPin, setEditPin] = useState('');
  const [editClearPin, setEditClearPin] = useState(false);
  const [editRecoveryQuestion, setEditRecoveryQuestion] = useState<string>(
    activeProfile?.recoveryQuestion ?? RECOVERY_QUESTIONS[0] ?? ''
  );
  const [editRecoveryAnswer, setEditRecoveryAnswer] = useState('');

  const [friendIdInput, setFriendIdInput] = useState(() => prefillFriendInput?.value ?? '');
  const [friendBusy, setFriendBusy] = useState(false);

  const [pinPromptId, setPinPromptId] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [forgotPinId, setForgotPinId] = useState<string | null>(null);
  const [forgotAnswerInput, setForgotAnswerInput] = useState('');
  const [forgotNewPinInput, setForgotNewPinInput] = useState('');

  const [cloudIdentifier, setCloudIdentifier] = useState('');
  const [cloudChecking, setCloudChecking] = useState(false);
  const [cloudInfo, setCloudInfo] = useState<{
    found: boolean;
    userId?: string;
    username?: string;
    displayName?: string;
    recoveryQuestion?: string;
    hasPin: boolean;
  } | null>(null);
  const [cloudMethod, setCloudMethod] = useState<'PIN' | 'RECOVERY'>('RECOVERY');
  const [cloudSecret, setCloudSecret] = useState('');
  const [cloudNewPin, setCloudNewPin] = useState('');
  const [cloudRecovering, setCloudRecovering] = useState(false);

  const [importText, setImportText] = useState('');
  const [copiedKey, setCopiedKey] = useState<'BACKUP' | 'USER_ID' | 'FRIEND_LINK' | null>(
    null
  );
  const [ownerPanelOpen, setOwnerPanelOpen] = useState(false);
  const [adminKeyInput, setAdminKeyInput] = useState(() => {
    try {
      return window.sessionStorage.getItem('ngebok_owner_admin_key') ?? '';
    } catch {
      return '';
    }
  });
  const [adminQuery, setAdminQuery] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminData, setAdminData] = useState<{
    totalAccounts: number;
    accounts: AdminAccountSummary[];
    rawExportJson: string;
  } | null>(null);
  const [copiedAdminUserId, setCopiedAdminUserId] = useState<string | null>(null);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetNewPinInput, setResetNewPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const lastHandledTabNonceRef = useRef<number>(requestedTab?.nonce ?? 0);
  const lastHandledPrefillNonceRef = useRef<number>(prefillFriendInput?.nonce ?? 0);
  const prevIsOpenRef = useRef<boolean>(isOpen);
  const activeProfileRef = useRef(activeProfile);
  activeProfileRef.current = activeProfile;
  const profileCountRef = useRef(profileState.profiles.length);
  profileCountRef.current = profileState.profiles.length;

  const syncEditFields = (p: PlayerProfile) => {
    setEditName(p.displayName);
    setEditBio(p.bio);
    setEditAvatar(p.avatarId);
    setEditPin('');
    setEditClearPin(false);
    setEditRecoveryQuestion(p.recoveryQuestion ?? RECOVERY_QUESTIONS[0] ?? '');
    setEditRecoveryAnswer('');
  };

  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (!isOpen) return;

    if (prefillFriendInput && prefillFriendInput.nonce !== lastHandledPrefillNonceRef.current) {
      lastHandledPrefillNonceRef.current = prefillFriendInput.nonce;
      setFriendIdInput(prefillFriendInput.value);
      setErrorMsg(null);
      setSuccessMsg(null);
      if (activeProfileRef.current) {
        setTab('FRIENDS');
        return;
      }
    }

    if (requestedTab && requestedTab.nonce !== lastHandledTabNonceRef.current) {
      lastHandledTabNonceRef.current = requestedTab.nonce;
      setErrorMsg(null);
      setSuccessMsg(null);
      if (requestedTab.tab === 'ACCOUNT' && activeProfileRef.current) {
        syncEditFields(activeProfileRef.current);
      }
      setTab(requestedTab.tab);
      return;
    }

    if (!wasOpen) {
      setErrorMsg(null);
      setSuccessMsg(null);
      if (activeProfileRef.current) {
        syncEditFields(activeProfileRef.current);
        setTab('ACCOUNT');
      } else {
        setTab(profileCountRef.current > 0 ? 'SWITCH' : 'CREATE');
      }
    }
  }, [isOpen, requestedTab, prefillFriendInput]);

  if (!isOpen) return null;

  const currentTab =
    (tab === 'ACCOUNT' || tab === 'FRIENDS') && !activeProfile
      ? profileState.profiles.length > 0
        ? 'SWITCH'
        : 'CREATE'
      : tab;

  const copyText = async (
    text: string,
    kind: 'BACKUP' | 'USER_ID' | 'FRIEND_LINK'
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setErrorMsg('Browser tidak mengizinkan salin otomatis.');
    }
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      onCreateAccount({
        username,
        displayName: displayName || username,
        avatarId,
        bio,
        pin: pin || undefined,
        recoveryQuestion: createRecoveryAnswer.trim() ? createRecoveryQuestion : undefined,
        recoveryAnswer: createRecoveryAnswer.trim() || undefined,
      });
      setUsername('');
      setDisplayName('');
      setBio('');
      setPin('');
      setCreateRecoveryAnswer('');
      setTab(friendIdInput ? 'FRIENDS' : 'ACCOUNT');
      setSuccessMsg('Akun berhasil dibuat & langsung dipakai!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat akun.');
    }
  };

  const handleSelectAccount = (profile: PlayerProfile) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setForgotPinId(null);
    if (profile.pin && pinPromptId !== profile.id) {
      setPinPromptId(profile.id);
      setPinInput('');
      return;
    }
    try {
      onLoginAccount(profile.id, profile.pin ? pinInput : undefined);
      setPinPromptId(null);
      setPinInput('');
      syncEditFields(profile);
      setTab(friendIdInput ? 'FRIENDS' : 'ACCOUNT');
      setSuccessMsg(`Masuk sebagai ${profile.displayName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PIN salah.');
    }
  };

  const handleSubmitForgotPin = (profileId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      onResetLocalPin(profileId, forgotAnswerInput, forgotNewPinInput.trim() || undefined);
      setForgotPinId(null);
      setForgotAnswerInput('');
      setForgotNewPinInput('');
      setPinPromptId(null);
      setPinInput('');
      setTab('ACCOUNT');
      setSuccessMsg(
        forgotNewPinInput.trim()
          ? 'PIN berhasil direset & kamu langsung masuk.'
          : 'PIN berhasil dihapus & kamu langsung masuk.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mereset PIN.');
    }
  };

  const handleCheckCloudAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCheckServerRecovery) return;
    const trimmed = cloudIdentifier.trim();
    if (!trimmed) {
      setErrorMsg('Masukkan Username atau User ID (misal NGB-XXXXX).');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setCloudChecking(true);
    try {
      const info = await onCheckServerRecovery(trimmed);
      setCloudInfo(info);
      setCloudSecret('');
      setCloudNewPin('');
      if (!info.found) {
        setErrorMsg(
          'Akun tidak ditemukan di server. Pastikan pernah online minimal sekali atau gunakan Kode Backup.'
        );
      } else {
        setCloudMethod(info.recoveryQuestion ? 'RECOVERY' : 'PIN');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memeriksa akun di server.');
    } finally {
      setCloudChecking(false);
    }
  };

  const handleRecoverCloudAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRecoverServerAccount || !cloudInfo?.found) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setCloudRecovering(true);
    try {
      await onRecoverServerAccount({
        identifier: cloudInfo.userId || cloudIdentifier.trim(),
        method: cloudMethod,
        secret: cloudSecret,
        newPin: cloudMethod === 'RECOVERY' && cloudNewPin.trim() ? cloudNewPin.trim() : undefined,
      });
      setCloudIdentifier('');
      setCloudInfo(null);
      setCloudSecret('');
      setCloudNewPin('');
      setTab('ACCOUNT');
      setSuccessMsg('Akun berhasil dipulihkan dari server & langsung dipakai!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulihkan akun dari server.');
    } finally {
      setCloudRecovering(false);
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      onUpdateProfile({
        displayName: editName,
        avatarId: editAvatar,
        bio: editBio,
        pin: editPin.trim() || undefined,
        clearPin: editClearPin,
        recoveryQuestion: editRecoveryAnswer.trim() ? editRecoveryQuestion : undefined,
        recoveryAnswer: editRecoveryAnswer.trim() || undefined,
      });
      setEditPin('');
      setEditClearPin(false);
      setEditRecoveryAnswer('');
      setSuccessMsg('Profil & keamanan diperbarui.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    }
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      onImportCode(importText);
      setImportText('');
      setTab('ACCOUNT');
      setSuccessMsg('Akun berhasil dipulihkan!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kode akun gagal diimpor.');
    }
  };

  const handleSubmitAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const parsed = parseFriendInput(friendIdInput);
    const identifier = parsed.userId || parsed.username;
    if (!identifier) {
      setErrorMsg('Masukkan User ID (misal NGB-7K4M2), @username, atau Link Add Friend.');
      return;
    }
    setFriendBusy(true);
    try {
      const notice = await onSendFriendRequest(identifier);
      setFriendIdInput('');
      setSuccessMsg(notice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim permintaan berteman.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleRespondRequest = async (requesterUserId: string, accept: boolean) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setFriendBusy(true);
    try {
      const notice = await onRespondFriendRequest(requesterUserId, accept);
      setSuccessMsg(notice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses permintaan.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleCancelRequest = async (targetUserId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setFriendBusy(true);
    try {
      const notice = await onCancelFriendRequest(targetUserId);
      setSuccessMsg(notice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membatalkan permintaan.');
    } finally {
      setFriendBusy(false);
    }
  };

  const winRate = activeProfile ? getProfileWinRate(activeProfile.stats) : 0;
  const rankTier = activeProfile
    ? getWinRateTier(winRate, activeProfile.stats.roundsPlayed)
    : 'Pendatang Baru';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      data-testid="profile-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 overscroll-contain"
    >
      <div className="w-full max-w-xl max-h-[88dvh] sm:max-h-[92dvh] rounded-t-2xl sm:rounded-2xl border border-[#785c3a] bg-[#1b110c] text-[#f5efe6] shadow-2xl flex flex-col overflow-hidden anim-sheet-up safe-pb">
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 bg-[#123d2d] border-b border-emerald-800/60 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="profile-modal-title"
              className="font-display text-lg sm:text-xl font-extrabold text-[#fbf8f1] flex items-center gap-2"
            >
              <UserCheck className="w-5 h-5 text-[#e0a42b] shrink-0" aria-hidden="true" />
              <span className="truncate">Profil, Winrate &amp; Teman</span>
            </h2>
            <p className="text-xs text-emerald-100/80 mt-0.5 truncate">
              {activeProfile
                ? `@${activeProfile.username} • ID: ${activeProfile.userId} • Winrate ${winRate}%`
                : 'Buat akun untuk dapatkan User ID, lacak Winrate & tambah teman'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="close-profile-btn"
            aria-label="Tutup modal profil"
            className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-2 rounded-lg text-emerald-100 hover:bg-black/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-[#3a261a] flex flex-wrap gap-2 bg-[#160e09] shrink-0">
          {activeProfile ? (
            <>
              <button
                type="button"
                data-testid="profile-tab-account"
                onClick={() => {
                  syncEditFields(activeProfile);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setTab('ACCOUNT');
                }}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  currentTab === 'ACCOUNT'
                    ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                    : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c] hover:text-[#f2ece0]'
                }`}
              >
                Profil Saya
              </button>

              <button
                type="button"
                data-testid="profile-tab-friends"
                onClick={() => {
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setTab('FRIENDS');
                  onRefreshFriendsStatus?.();
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                  currentTab === 'FRIENDS'
                    ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                    : 'bg-[#120b07] text-[#c7bfb0] border-[#785c3a] hover:text-[#f2ece0]'
                }`}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Teman ({activeProfile.friends.length})</span>
                {(activeProfile.incomingFriendRequests?.length ?? 0) > 0 ? (
                  <span
                    data-testid="tab-friend-requests-count"
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                      currentTab === 'FRIENDS'
                        ? 'bg-[#1a110b] text-[#f2ece0]'
                        : 'bg-[#e0a42b] text-[#1a110b]'
                    }`}
                  >
                    {activeProfile.incomingFriendRequests?.length}
                  </span>
                ) : null}
              </button>
            </>
          ) : null}

          <button
            type="button"
            data-testid="profile-tab-create"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setTab('CREATE');
            }}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              currentTab === 'CREATE'
                ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c] hover:text-[#f2ece0]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            Buat Akun
          </button>

          <button
            type="button"
            data-testid="profile-tab-switch"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setTab('SWITCH');
            }}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              currentTab === 'SWITCH'
                ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c] hover:text-[#f2ece0]'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            Akun ({profileState.profiles.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {errorMsg ? (
            <div className="rounded-lg border border-red-700/80 bg-red-950/90 px-3 py-2 text-xs text-red-200 font-medium">
              {errorMsg}
            </div>
          ) : null}
          {successMsg ? (
            <div className="rounded-lg border border-emerald-700/70 bg-emerald-950/80 px-3 py-2 text-xs text-emerald-200 font-medium">
              {successMsg}
            </div>
          ) : null}

          {currentTab === 'ACCOUNT' && activeProfile ? (
            <div className="space-y-4">
              {/* Active Identity + User ID Card */}
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      playerId="p1"
                      avatarId={activeProfile.avatarId}
                      size="lg"
                      isActive
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display font-extrabold text-base text-[#fbf8f1] truncate">
                          {activeProfile.displayName}
                        </span>
                        <span className="rounded-md bg-[#123d2d] border border-[#2f634b] px-2 py-0.5 text-[10px] font-bold text-[#c6dfd0]">
                          {rankTier}
                        </span>
                      </div>
                      <div className="text-xs font-mono-num text-[#e7cf9e] mt-0.5">
                        @{activeProfile.username} •{' '}
                        <strong data-testid="profile-user-id">{activeProfile.userId}</strong>
                      </div>
                      {activeProfile.bio ? (
                        <p className="text-[11px] text-[#c7bfb0] truncate mt-0.5">
                          {activeProfile.bio}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onLogoutAccount();
                      setTab('SWITCH');
                    }}
                    data-testid="profile-logout-btn"
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#4a3021] bg-[#2a1a12] px-3 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#382318] cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Keluar
                  </button>
                </div>

                {/* Copy User ID / Invite Friend Link */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#2a1b12]">
                  <button
                    type="button"
                    onClick={() => copyText(activeProfile.userId, 'USER_ID')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#614729] bg-[#291e12] px-3 py-1 text-xs font-bold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer"
                  >
                    {copiedKey === 'USER_ID' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#b7d9c5]" aria-hidden="true" />
                        ID Disalin!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Salin User ID ({activeProfile.userId})
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => copyText(buildFriendInviteUrl(activeProfile), 'FRIEND_LINK')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#2f634b] bg-[#123d2d] px-3 py-1 text-xs font-bold text-[#c6dfd0] hover:bg-[#184f3b] cursor-pointer"
                  >
                    {copiedKey === 'FRIEND_LINK' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#e7cf9e]" aria-hidden="true" />
                        Link Add Friend Disalin!
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Bagikan Link Add Friend
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Dedicated Winrate Hero Card */}
              <div
                data-testid="profile-winrate-card"
                className="rounded-xl border border-[#2f634b] bg-[#0e2d22] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b7d9c5]">
                      <Trophy className="w-3.5 h-3.5 text-[#e0a42b]" aria-hidden="true" />
                      Winrate Menang Murni
                    </span>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <strong
                        data-testid="profile-winrate-value"
                        className="font-mono-num text-2xl sm:text-3xl font-extrabold text-[#fbf8f1]"
                      >
                        {winRate}%
                      </strong>
                      <span className="text-xs text-[#c6dfd0]">
                        {activeProfile.stats.pureWins} menang dari {activeProfile.stats.roundsPlayed} ronde
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] uppercase tracking-wider text-[#9eb2a7]">
                      Rekor Ronde
                    </span>
                    <strong className="font-mono-num text-lg font-extrabold text-[#e7cf9e]">
                      {activeProfile.stats.bestRoundDelta ?? '-'}
                    </strong>
                  </div>
                </div>

                <div className="h-2.5 w-full rounded-full bg-[#071812] overflow-hidden border border-[#214536]">
                  <div
                    className="h-full rounded-full bg-[#c69032] transition-[width] duration-300"
                    style={{ width: `${Math.max(activeProfile.stats.roundsPlayed > 0 ? 4 : 0, winRate)}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="rounded-lg bg-[#082017] border border-[#1d4233] px-2 py-1.5">
                    <span className="block text-[10px] text-[#9eb2a7]">Total Ronde</span>
                    <strong className="font-mono-num text-sm font-extrabold text-[#f2ece0]">
                      {activeProfile.stats.roundsPlayed}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-[#082017] border border-[#1d4233] px-2 py-1.5">
                    <span className="block text-[10px] text-[#9eb2a7]">Jadi Ketua RT</span>
                    <strong className="font-mono-num text-sm font-extrabold text-[#e7cf9e]">
                      {activeProfile.stats.rtCrowns}×
                    </strong>
                  </div>
                  <div className="rounded-lg bg-[#082017] border border-[#1d4233] px-2 py-1.5">
                    <span className="block text-[10px] text-[#9eb2a7]">Kena Bute</span>
                    <strong className="font-mono-num text-sm font-extrabold text-[#f0b4ae]">
                      {activeProfile.stats.buteCount}×
                    </strong>
                  </div>
                </div>
              </div>

              {/* Edit Profile Form */}
              <form
                onSubmit={handleSaveEdit}
                className="rounded-xl border border-[#3a261a] bg-[#140c08] p-4 space-y-3"
              >
                <h3 className="font-display text-sm font-bold text-[#e7cf9e]">
                  Ubah Profil &amp; Avatar
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-[11px] font-semibold text-[#c7bfb0] mb-1">
                      Nama di Meja
                    </span>
                    <input
                      type="text"
                      maxLength={18}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-3 text-sm font-semibold text-[#f2ece0] focus:border-[#c69032] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-semibold text-[#c7bfb0] mb-1">
                      Gelar / Motto Singkat
                    </span>
                    <input
                      type="text"
                      maxLength={48}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-3 text-sm text-[#f2ece0] focus:border-[#c69032] focus:outline-none"
                    />
                  </label>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-[#c7bfb0] mb-1.5">
                    Pilih Avatar Meja
                  </span>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {AVATAR_OPTIONS.map((av) => (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setEditAvatar(av.id)}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-2 cursor-pointer transition-colors ${
                          editAvatar === av.id
                            ? 'border-[#c69032] bg-[#2a1d11]'
                            : 'border-[#3a261a] bg-[#120b07] hover:border-[#614729]'
                        }`}
                      >
                        <PlayerAvatar playerId="p1" avatarId={av.id} size="sm" />
                        <span className="text-[10px] font-semibold text-[#dfd1b5] leading-tight text-center">
                          {av.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-[#3a261a] bg-[#120b07] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#e7cf9e] inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#c69032]" aria-hidden="true" />
                      Keamanan &amp; Antisipasi Lupa Akun
                    </span>
                    <span className="text-[10px] text-[#9eb2a7]">
                      {activeProfile.pin ? 'PIN Aktif' : 'Tanpa PIN'} •{' '}
                      {activeProfile.recoveryQuestion ? 'Pemulihan Siap' : 'Belum Diatur'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="block text-[10px] font-semibold text-[#c7bfb0] mb-1">
                        {activeProfile.pin ? 'Ganti PIN Baru (4–6 angka)' : 'Pasang PIN (4–6 angka)'}
                      </span>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={editPin}
                        onChange={(e) => {
                          setEditPin(e.target.value);
                          if (e.target.value) setEditClearPin(false);
                        }}
                        placeholder="Kosongkan jika tetap"
                        className="w-full min-h-[38px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-3 text-xs font-mono-num text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="block text-[10px] font-semibold text-[#c7bfb0] mb-1">
                        Pertanyaan Pemulihan (jika lupa PIN/HP)
                      </span>
                      <select
                        value={editRecoveryQuestion}
                        onChange={(e) => setEditRecoveryQuestion(e.target.value)}
                        className="w-full min-h-[38px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-2.5 text-xs text-[#f2ece0] focus:border-[#c69032] focus:outline-none"
                      >
                        {RECOVERY_QUESTIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={48}
                      value={editRecoveryAnswer}
                      onChange={(e) => setEditRecoveryAnswer(e.target.value)}
                      placeholder={
                        activeProfile.recoveryQuestion
                          ? 'Isi jawaban baru untuk mengganti jawaban pemulihan'
                          : 'Jawaban rahasia (min. 2 karakter)'
                      }
                      className="flex-1 min-w-[200px] min-h-[38px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-3 text-xs text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                    />
                    {activeProfile.pin ? (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#e7cf9e] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={editClearPin}
                          onChange={(e) => {
                            setEditClearPin(e.target.checked);
                            if (e.target.checked) setEditPin('');
                          }}
                          className="rounded border-[#614729] accent-[#c69032]"
                        />
                        Hapus PIN
                      </label>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(exportProfileCode(activeProfile), 'BACKUP')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#442d1f] bg-[#261912] px-3 py-1.5 text-xs font-semibold text-[#e7cf9e] hover:bg-[#332219] cursor-pointer"
                    >
                      {copiedKey === 'BACKUP' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#b7d9c5]" aria-hidden="true" />
                          Kode Backup Disalin!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          Salin Kode Backup
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      data-testid="download-backup-card-btn"
                      onClick={() => {
                        downloadProfileBackupCard(activeProfile);
                        setSuccessMsg('Kartu akun (.txt) berhasil diunduh! Simpan di HP atau Google Drive.');
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#2a624b] bg-[#0d2a1f] px-3 py-1.5 text-xs font-semibold text-[#b7d9c5] hover:bg-[#133b2c] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Simpan Kartu (.txt)
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#e0a42b] px-4 py-1.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </form>

              {/* Collapsible Owner-Only Server Account Backup & Recovery Panel */}
              {onAdminListAccounts ? (
                <div className="rounded-xl border border-[#785c3a] bg-[#120b07] p-3.5 space-y-3">
                  <button
                    type="button"
                    data-testid="toggle-owner-panel-btn"
                    onClick={() => setOwnerPanelOpen((v) => !v)}
                    className="w-full min-h-[38px] flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#e7cf9e]">
                      <Shield className="w-4 h-4 text-[#d4a03f]" aria-hidden="true" />
                      Akses Owner Server (Cek &amp; Backup Akun Teman)
                    </span>
                    <span className="text-[11px] font-semibold text-[#c7bfb0]">
                      {ownerPanelOpen ? 'Tutup' : 'Buka'}
                    </span>
                  </button>

                  {ownerPanelOpen ? (
                    <div className="space-y-3 pt-2 border-t border-[#3a261a]">
                      <p className="text-[11px] text-[#c7bfb0] leading-relaxed">
                        Khusus pemilik server (verifikasi <code className="text-[#e7cf9e]">NGEBOK_ADMIN_KEY</code>{' '}
                        + akun Owner terdaftar). Bisa salin kode backup <code className="text-[#e7cf9e]">NGB1:</code>{' '}
                        atau atur ulang PIN jika temanmu kehilangan HP / lupa akun.
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="password"
                          value={adminKeyInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAdminKeyInput(val);
                            try {
                              window.sessionStorage.setItem('ngebok_owner_admin_key', val);
                            } catch {
                              // ignore storage error
                            }
                          }}
                          data-testid="admin-key-input"
                          placeholder="Kunci Admin Server (NGEBOK_ADMIN_KEY)"
                          className="min-h-[42px] rounded-lg border border-[#785c3a] bg-[#1b110c] px-3 text-xs text-[#f2ece0] placeholder:text-[#9e9484] focus:border-[#c69032] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={adminQuery}
                          onChange={(e) => setAdminQuery(e.target.value)}
                          data-testid="admin-search-input"
                          placeholder="Cari nama, @username, atau NGB-..."
                          className="min-h-[42px] rounded-lg border border-[#785c3a] bg-[#1b110c] px-3 text-xs text-[#f2ece0] placeholder:text-[#9e9484] focus:border-[#c69032] focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={adminLoading || !adminKeyInput.trim()}
                          data-testid="admin-load-accounts-btn"
                          onClick={async () => {
                            setErrorMsg(null);
                            setSuccessMsg(null);
                            setAdminLoading(true);
                            try {
                              const res = await onAdminListAccounts(adminKeyInput, adminQuery);
                              setAdminData(res);
                              setSuccessMsg(`Berhasil memuat ${res.totalAccounts} akun dari server.`);
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Gagal mengakses server.'
                              );
                            } finally {
                              setAdminLoading(false);
                            }
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#c69032] px-4 text-xs font-extrabold text-[#1a110b] hover:bg-[#ebb340] disabled:opacity-60 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          {adminLoading ? 'Memuat...' : 'Muat Akun Server'}
                        </button>

                        {adminData ? (
                          <button
                            type="button"
                            data-testid="admin-export-json-btn"
                            onClick={() => {
                              const blob = new Blob([adminData.rawExportJson], {
                                type: 'application/json;charset=utf-8',
                              });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `ngebok-accounts-backup-${new Date()
                                .toISOString()
                                .slice(0, 10)}.json`;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                              setSuccessMsg('Backup JSON seluruh akun server berhasil diunduh!');
                            }}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#529274] bg-[#123d2d] px-3 text-xs font-bold text-[#c6dfd0] hover:bg-[#174d39] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            Download JSON ({adminData.totalAccounts} Akun)
                          </button>
                        ) : null}
                      </div>

                      {adminData ? (
                        <div
                          data-testid="admin-accounts-list"
                          className="max-h-64 overflow-y-auto space-y-2 pr-0.5"
                        >
                          {adminData.accounts.length === 0 ? (
                            <p className="text-xs text-[#c7bfb0] py-3 text-center">
                              Tidak ada akun yang cocok dengan pencarian.
                            </p>
                          ) : (
                            adminData.accounts.map((acc) => (
                              <div
                                key={acc.userId}
                                data-testid={`admin-acc-${acc.userId}`}
                                className="rounded-lg border border-[#3a261a] bg-[#1a110c] p-2.5 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-display text-xs font-bold text-[#fbf8f1]">
                                        {acc.displayName}
                                      </span>
                                      <span className="font-mono-num text-[10px] text-[#e7cf9e]">
                                        {acc.userId} · @{acc.username}
                                      </span>
                                      {acc.online ? (
                                        <span className="rounded bg-[#233a18] border border-[#529274] px-1.5 py-0.5 text-[9px] font-bold text-[#d4f0c0]">
                                          Online
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="text-[10px] text-[#c7bfb0]">
                                      Main {acc.stats.roundsPlayed}x · Menang {acc.stats.pureWins}x ·
                                      RT {acc.stats.rtCrowns}x · Teman {acc.friendsCount} ·{' '}
                                      {acc.hasPin ? 'PIN Aktif' : 'Tanpa PIN'}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await navigator.clipboard.writeText(acc.backupCode);
                                          setCopiedAdminUserId(acc.userId);
                                          setSuccessMsg(
                                            `Kode backup ${acc.displayName} (${acc.userId}) disalin! Kirim ke temanmu untuk dipulihkan.`
                                          );
                                          window.setTimeout(
                                            () => setCopiedAdminUserId(null),
                                            2200
                                          );
                                        } catch {
                                          setErrorMsg('Gagal menyalin ke clipboard.');
                                        }
                                      }}
                                      className="min-h-[34px] inline-flex items-center gap-1 rounded-md border border-[#785c3a] bg-[#291e12] px-2.5 text-[11px] font-bold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer"
                                    >
                                      <Copy className="w-3 h-3" aria-hidden="true" />
                                      {copiedAdminUserId === acc.userId
                                        ? 'Disalin!'
                                        : 'Salin NGB1'}
                                    </button>

                                    {onAdminResetPin ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setResetTargetId((curr) =>
                                            curr === acc.userId ? null : acc.userId
                                          );
                                          setResetNewPinInput('');
                                        }}
                                        className="min-h-[34px] rounded-md border border-[#529274] bg-[#112c21] px-2.5 text-[11px] font-bold text-[#c6dfd0] hover:bg-[#173b2d] cursor-pointer"
                                      >
                                        Atur PIN
                                      </button>
                                    ) : null}
                                  </div>
                                </div>

                                {resetTargetId === acc.userId && onAdminResetPin ? (
                                  <div className="flex items-center gap-1.5 pt-1 border-t border-[#3a261a]">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      maxLength={6}
                                      value={resetNewPinInput}
                                      onChange={(e) => setResetNewPinInput(e.target.value)}
                                      placeholder="PIN baru 4–6 angka"
                                      className="flex-1 min-h-[36px] rounded-md border border-[#785c3a] bg-[#120b07] px-2.5 text-xs font-mono-num text-[#f2ece0]"
                                    />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setErrorMsg(null);
                                        try {
                                          const r = await onAdminResetPin(
                                            adminKeyInput,
                                            acc.userId,
                                            resetNewPinInput
                                          );
                                          setResetTargetId(null);
                                          setResetNewPinInput('');
                                          setSuccessMsg(
                                            r.cleared
                                              ? `PIN ${r.displayName} dihapus.`
                                              : `PIN baru untuk ${r.displayName} (@${r.username}) berhasil disimpan!`
                                          );
                                          const refreshed = await onAdminListAccounts(
                                            adminKeyInput,
                                            adminQuery
                                          );
                                          setAdminData(refreshed);
                                        } catch (err) {
                                          setErrorMsg(
                                            err instanceof Error
                                              ? err.message
                                              : 'Gagal mengatur PIN.'
                                          );
                                        }
                                      }}
                                      className="min-h-[36px] rounded-md bg-[#c69032] px-3 text-xs font-extrabold text-[#1a110b] cursor-pointer"
                                    >
                                      Simpan PIN
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            ))
                          )}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {currentTab === 'FRIENDS' && activeProfile ? (
            <div className="space-y-4">
              {/* Your User ID & Username Banner */}
              <div className="rounded-xl border border-[#785c3a] bg-[#140c08] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[#b7afa0]">
                    User ID &amp; Username Kamu
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <strong className="font-mono-num text-base font-extrabold text-[#e7cf9e]">
                      {activeProfile.userId}
                    </strong>
                    <span className="text-xs font-semibold text-[#c7bfb0]">
                      @{activeProfile.username}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(activeProfile.userId, 'USER_ID')}
                    className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#785c3a] bg-[#291e12] px-2.5 text-xs font-bold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer"
                  >
                    {copiedKey === 'USER_ID' ? 'Disalin!' : 'Salin ID'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(buildFriendInviteUrl(activeProfile), 'FRIEND_LINK')}
                    className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#529274] bg-[#123d2d] px-2.5 text-xs font-bold text-[#c6dfd0] hover:bg-[#184f3b] cursor-pointer"
                  >
                    {copiedKey === 'FRIEND_LINK' ? 'Link Disalin!' : 'Salin Link'}
                  </button>
                </div>
              </div>

              {/* Section 1: Incoming Friend Requests (awaiting your confirmation) */}
              {(activeProfile.incomingFriendRequests?.length ?? 0) > 0 ? (
                <div
                  data-testid="incoming-friend-requests-section"
                  className="rounded-xl border border-[#c69032] bg-[#24160c] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-extrabold text-[#f5d07a]">
                      Permintaan Berteman Masuk ({activeProfile.incomingFriendRequests!.length})
                    </h3>
                    <span className="text-[11px] font-semibold text-[#dfd1b5]">
                      Konfirmasi untuk berteman
                    </span>
                  </div>

                  <div className="space-y-2">
                    {activeProfile.incomingFriendRequests!.map((req) => (
                      <div
                        key={req.userId}
                        data-testid={`friend-request-incoming-${req.userId}`}
                        className="rounded-lg border border-[#785c3a] bg-[#140c08] p-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onViewPlayerProfile?.({
                              userId: req.userId,
                              displayName: req.displayName,
                              username: req.username,
                              avatarId: req.avatarId,
                              winRate: req.winRate,
                              roundsPlayed: req.roundsPlayed,
                            })
                          }
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer hover:opacity-90"
                          title={`Lihat profil ${req.displayName}`}
                        >
                          <PlayerAvatar playerId="p1" avatarId={req.avatarId} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-display font-bold text-sm text-[#fbf8f1] truncate underline-offset-2 hover:underline">
                                {req.displayName}
                              </span>
                              {req.winRate !== undefined ? (
                                <span className="rounded bg-[#123d2d] border border-[#529274] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#b7d9c5]">
                                  WR {req.winRate}%
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] font-mono-num text-[#c7bfb0]">
                              {req.userId}
                              {req.username ? ` · @${req.username}` : ''}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={friendBusy}
                            onClick={() => void handleRespondRequest(req.userId, true)}
                            data-testid={`friend-accept-${req.userId}`}
                            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#c69032] px-3 text-xs font-extrabold text-[#1a110b] hover:bg-[#e0a42b] disabled:opacity-60 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Terima
                          </button>
                          <button
                            type="button"
                            disabled={friendBusy}
                            onClick={() => void handleRespondRequest(req.userId, false)}
                            data-testid={`friend-decline-${req.userId}`}
                            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[#a84c42] bg-[#361715] px-3 text-xs font-bold text-[#f0b4ae] hover:bg-[#4a1e1b] disabled:opacity-60 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            Tolak
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Section 2: Send Friend Request Form */}
              <form
                onSubmit={(e) => void handleSubmitAddFriend(e)}
                className="rounded-xl border border-[#785c3a] bg-[#140c08] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#e7cf9e]">
                    Kirim Permintaan Berteman
                  </h3>
                  {onRefreshFriendsStatus ? (
                    <button
                      type="button"
                      onClick={onRefreshFriendsStatus}
                      data-testid="friends-refresh-btn"
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-[#b7d9c5] hover:text-white cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      Refresh
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={friendIdInput}
                    onChange={(e) => setFriendIdInput(e.target.value)}
                    data-testid="friend-userid-input"
                    placeholder="User ID (NGB-7K4M2), @username, atau Link"
                    className="flex-1 min-h-[44px] rounded-lg border border-[#785c3a] bg-[#120b07] px-3 text-xs font-mono-num text-[#f2ece0] placeholder:text-[#9e9484] focus:border-[#c69032] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={friendBusy}
                    data-testid="friend-add-btn"
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#e0a42b] px-4 py-1.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] disabled:opacity-60 cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    {friendBusy ? 'Mengirim...' : 'Kirim Permintaan'}
                  </button>
                </div>

                <p className="text-[11px] text-[#c7bfb0]">
                  {wsStatus === 'CONNECTED'
                    ? 'Terhubung live: permintaan langsung masuk ke daftar konfirmasi teman.'
                    : 'Teman akan menerima permintaan di tab Teman akunnya untuk dikonfirmasi.'}
                </p>
              </form>

              {/* Section 3: Pending Outgoing Requests */}
              {(activeProfile.outgoingFriendRequests?.length ?? 0) > 0 ? (
                <div
                  data-testid="outgoing-friend-requests-section"
                  className="rounded-xl border border-[#785c3a] bg-[#140c08] p-3.5 space-y-2"
                >
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#dfd1b5]">
                    Menunggu Konfirmasi Teman ({activeProfile.outgoingFriendRequests!.length})
                  </h3>
                  <div className="space-y-1.5">
                    {activeProfile.outgoingFriendRequests!.map((req) => (
                      <div
                        key={req.userId}
                        data-testid={`friend-request-outgoing-${req.userId}`}
                        className="rounded-lg border border-[#3a261a] bg-[#1b110c] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerAvatar playerId="p1" avatarId={req.avatarId} size="sm" />
                          <div className="min-w-0">
                            <span className="block font-display text-xs font-bold text-[#f2ece0] truncate">
                              {req.displayName}
                            </span>
                            <span className="block text-[10px] font-mono-num text-[#c7bfb0]">
                              {req.userId}
                              {req.username ? ` · @${req.username}` : ''} · Menunggu konfirmasi
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={friendBusy}
                          onClick={() => void handleCancelRequest(req.userId)}
                          data-testid={`friend-cancel-${req.userId}`}
                          className="min-h-[36px] rounded-md border border-[#785c3a] bg-[#261912] px-2.5 text-[11px] font-semibold text-[#e7cf9e] hover:bg-[#332219] disabled:opacity-60 cursor-pointer shrink-0"
                        >
                          Batal
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Section 4: Confirmed Mutual Friends List */}
              <div className="space-y-2">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#dfd1b5] px-0.5">
                  Teman Terkonfirmasi ({activeProfile.friends.length})
                </h3>
                {activeProfile.friends.length === 0 ? (
                  <div className="rounded-xl border border-[#785c3a] bg-[#140c08] p-5 text-center text-xs text-[#c7bfb0]">
                    Belum ada teman terkonfirmasi. Kirim permintaan pakai <strong>User ID</strong>,{' '}
                    <strong>@username</strong>, atau terima permintaan yang masuk di atas!
                  </div>
                ) : (
                  activeProfile.friends.map((friend) => {
                    const live = friendLiveMap?.get(friend.userId);
                    const shownName = live?.displayName ?? friend.displayName;
                    const shownAvatar = live?.avatarId ?? friend.avatarId;
                    const shownWr = live?.winRate ?? friend.winRate;
                    const isOnline = Boolean(live?.online);
                    const friendRoom = live?.roomCode ?? null;

                    return (
                      <div
                        key={friend.userId}
                        data-testid={`friend-row-${friend.userId}`}
                        className="rounded-xl border border-[#785c3a] bg-[#140c08] p-3 flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlayerAvatar
                            playerId="p1"
                            avatarId={shownAvatar}
                            size="sm"
                            isActive={isOnline}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-display font-bold text-sm text-[#fbf8f1] truncate">
                                {shownName}
                              </span>
                              {shownWr !== undefined ? (
                                <span className="rounded bg-[#123d2d] border border-[#529274] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#b7d9c5]">
                                  WR {shownWr}%
                                </span>
                              ) : null}
                              {isOnline ? (
                                <span className="inline-flex items-center gap-1 rounded bg-[#233a18] border border-[#529274] px-1.5 py-0.5 text-[10px] font-bold text-[#d4f0c0]">
                                  <Radio className="w-2.5 h-2.5" aria-hidden="true" />
                                  {friendRoom ? `Room ${friendRoom}` : 'Online'}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] font-mono-num text-[#c7bfb0]">
                              {friend.userId}
                              {friend.username ? ` · @${friend.username}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {onViewPlayerProfile ? (
                            <button
                              type="button"
                              onClick={() =>
                                onViewPlayerProfile({
                                  userId: friend.userId,
                                  displayName: shownName,
                                  username: live?.username ?? friend.username,
                                  avatarId: shownAvatar,
                                  winRate: shownWr,
                                  roundsPlayed: live?.roundsPlayed ?? friend.roundsPlayed,
                                  online: isOnline,
                                  roomCode: friendRoom,
                                })
                              }
                              data-testid={`friend-view-profile-${friend.userId}`}
                              aria-label={`Lihat profil ${shownName}`}
                              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-[#785c3a] bg-[#261912] px-2.5 py-1 text-xs font-bold text-[#e7cf9e] hover:bg-[#332219] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              Profil
                            </button>
                          ) : null}

                          {friendRoom && onJoinFriendRoom ? (
                            <button
                              type="button"
                              onClick={() => {
                                onJoinFriendRoom(friendRoom);
                                onClose();
                              }}
                              className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#1e5a42] border border-[#529274] px-3 py-1 text-xs font-bold text-[#f2ece0] hover:bg-[#256d50] cursor-pointer"
                            >
                              Gabung
                            </button>
                          ) : null}

                          {onlineLobbyRoomCode && isOnline && onInviteFriend ? (
                            <button
                              type="button"
                              onClick={() => {
                                onInviteFriend(friend.userId);
                                setSuccessMsg(`Undangan room ${onlineLobbyRoomCode} dikirim ke ${shownName}!`);
                              }}
                              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-[#c69032] px-3 py-1 text-xs font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer"
                            >
                              <Send className="w-3 h-3" aria-hidden="true" />
                              Undang
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => onRemoveFriend(friend.userId)}
                            data-testid={`friend-remove-${friend.userId}`}
                            aria-label={`Hapus teman ${shownName}`}
                            className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg border border-[#a84c42] bg-[#361715] text-[#f0b4ae] hover:bg-[#4a1e1b] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}

          {currentTab === 'CREATE' ? (
            <form onSubmit={handleSubmitCreate} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#e7cf9e] mb-1">
                    Username (unik, min. 3 karakter) *
                  </span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={20}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    data-testid="profile-create-username"
                    placeholder="misal: putra_rt01"
                    className="w-full min-h-[44px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-sm font-mono-num text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-[#e7cf9e] mb-1">
                    Nama Panggilan di Meja *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={18}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    data-testid="profile-create-displayname"
                    placeholder="misal: Bang Putra"
                    className="w-full min-h-[44px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-sm font-semibold text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#c7bfb0] mb-1">
                    Gelar / Motto (opsional)
                  </span>
                  <input
                    type="text"
                    maxLength={48}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="misal: Anti Bute, Spesialis Kembar"
                    className="w-full min-h-[44px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-sm text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-[#c7bfb0] mb-1">
                    PIN Keamanan 4–6 Angka (opsional)
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Kosongkan jika tanpa PIN"
                    className="w-full min-h-[44px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-sm font-mono-num text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                  />
                </label>

                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#3a261a] bg-[#120b07] p-3">
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#e7cf9e] mb-1">
                      Pertanyaan Pemulihan (jika lupa PIN / ganti HP)
                    </span>
                    <select
                      value={createRecoveryQuestion}
                      onChange={(e) => setCreateRecoveryQuestion(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-2.5 text-xs text-[#f2ece0] focus:border-[#c69032] focus:outline-none"
                    >
                      {RECOVERY_QUESTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-xs font-semibold text-[#e7cf9e] mb-1">
                      Jawaban Rahasia (opsional, disarankan)
                    </span>
                    <input
                      type="text"
                      maxLength={48}
                      value={createRecoveryAnswer}
                      onChange={(e) => setCreateRecoveryAnswer(e.target.value)}
                      placeholder="Contoh: Bandung / Mochi"
                      className="w-full min-h-[40px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-3 text-xs text-[#f2ece0] placeholder:text-[#7c7364] focus:border-[#c69032] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#e7cf9e] mb-1.5">
                  Pilih Avatar Karakter
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {AVATAR_OPTIONS.map((av) => (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setAvatarId(av.id)}
                      data-testid={`profile-avatar-opt-${av.id}`}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 cursor-pointer transition-colors ${
                        avatarId === av.id
                          ? 'border-[#c69032] bg-[#2a1d11]'
                          : 'border-[#3a261a] bg-[#120b07] hover:border-[#614729]'
                      }`}
                    >
                      <PlayerAvatar playerId="p1" avatarId={av.id} size="sm" />
                      <span className="text-[10px] font-semibold text-[#dfd1b5] leading-tight text-center">
                        {av.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                data-testid="profile-create-submit"
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a42b] px-5 py-2.5 text-sm font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer shadow-md"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                Buat &amp; Masuk ke Akun
              </button>
            </form>
          ) : null}

          {currentTab === 'SWITCH' ? (
            <div className="space-y-4">
              {profileState.profiles.length === 0 ? (
                <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-5 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#dfd1b5]">
                    Belum ada akun tersimpan di perangkat ini.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('CREATE')}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-lg bg-[#e0a42b] px-4 py-2 text-xs font-extrabold text-[#1d120c] cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    Buat Akun Pertama
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {profileState.profiles.map((p) => {
                    const isCurrent = activeProfile?.id === p.id;
                    const needsPinPrompt = pinPromptId === p.id;
                    const wr = getProfileWinRate(p.stats);
                    return (
                      <div
                        key={p.id}
                        className={`rounded-xl border p-3 space-y-2 ${
                          isCurrent
                            ? 'border-[#c69032] bg-[#173025]'
                            : 'border-[#3a261a] bg-[#140c08]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar playerId="p1" avatarId={p.avatarId} size="sm" isActive={isCurrent} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-display font-bold text-sm text-[#fbf8f1] truncate">
                                  {p.displayName}
                                </span>
                                <span className="rounded bg-[#123d2d] border border-[#2f634b] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#b7d9c5]">
                                  WR {wr}%
                                </span>
                                {p.pin ? (
                                  <KeyRound className="w-3 h-3 text-[#e7cf9e] shrink-0" aria-label="Dilindungi PIN" />
                                ) : null}
                              </div>
                              <div className="text-[11px] font-mono-num text-[#c7bfb0] truncate">
                                {p.userId} • @{p.username} • {p.stats.roundsPlayed} ronde
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isCurrent ? (
                              <span className="rounded-md bg-[#c69032] px-2.5 py-1 text-[11px] font-extrabold text-[#1a110b]">
                                Aktif
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSelectAccount(p)}
                                className="min-h-[38px] rounded-lg bg-[#1e5a42] border border-[#34785b] px-3 py-1 text-xs font-bold text-[#f2ece0] hover:bg-[#256d50] cursor-pointer"
                              >
                                Masuk
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteAccount(p.id)}
                              aria-label={`Hapus akun ${p.displayName}`}
                              className="min-h-[38px] min-w-[38px] rounded-lg border border-[#5c2c28] bg-[#361715] text-[#f0b4ae] hover:bg-[#4a1e1b] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {needsPinPrompt ? (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center gap-2">
                              <input
                                type="password"
                                inputMode="numeric"
                                maxLength={6}
                                value={pinInput}
                                onChange={(e) => setPinInput(e.target.value)}
                                placeholder="Masukkan PIN akun"
                                className="flex-1 min-h-[38px] rounded-lg border border-[#614729] bg-[#120b07] px-3 text-xs font-mono-num text-[#f2ece0]"
                              />
                              <button
                                type="button"
                                onClick={() => handleSelectAccount(p)}
                                className="min-h-[38px] rounded-lg bg-[#e0a42b] px-3 text-xs font-extrabold text-[#1d120c] cursor-pointer"
                              >
                                Buka
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorMsg(null);
                                  setSuccessMsg(null);
                                  setForgotPinId((prev) => (prev === p.id ? null : p.id));
                                  setForgotAnswerInput('');
                                  setForgotNewPinInput('');
                                }}
                                className="min-h-[38px] rounded-lg border border-[#442d1f] bg-[#261912] px-2.5 text-[11px] font-semibold text-[#e7cf9e] hover:bg-[#332219] cursor-pointer"
                              >
                                Lupa PIN?
                              </button>
                            </div>

                            {forgotPinId === p.id ? (
                              <div className="rounded-lg border border-[#614729] bg-[#120b07] p-2.5 space-y-2">
                                {p.recoveryQuestion ? (
                                  <>
                                    <p className="text-[11px] text-[#e7cf9e] font-semibold">
                                      Pertanyaan: {p.recoveryQuestion}
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        value={forgotAnswerInput}
                                        onChange={(e) => setForgotAnswerInput(e.target.value)}
                                        placeholder="Jawaban rahasia kamu"
                                        className="min-h-[36px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-2.5 text-xs text-[#f2ece0]"
                                      />
                                      <input
                                        type="password"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={forgotNewPinInput}
                                        onChange={(e) => setForgotNewPinInput(e.target.value)}
                                        placeholder="PIN baru (kosong = hapus PIN)"
                                        className="min-h-[36px] rounded-lg border border-[#3f291c] bg-[#1b110c] px-2.5 text-xs font-mono-num text-[#f2ece0]"
                                      />
                                    </div>
                                    <div className="flex justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleSubmitForgotPin(p.id)}
                                        className="min-h-[34px] rounded-lg bg-[#e0a42b] px-3 text-xs font-extrabold text-[#1d120c] cursor-pointer"
                                      >
                                        Reset PIN &amp; Masuk
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <p className="text-[11px] text-[#c7bfb0]">
                                    Akun lokal ini belum mengatur Pertanyaan Pemulihan. Gunakan panel{' '}
                                    <strong className="text-[#e7cf9e]">Pulihkan dari Server</strong>{' '}
                                    atau <strong className="text-[#e7cf9e]">Kode Backup</strong> di
                                    bawah.
                                  </p>
                                )}
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Recover Account from VPS Server */}
              {onCheckServerRecovery && onRecoverServerAccount ? (
                <div
                  data-testid="cloud-recovery-card"
                  className="rounded-xl border border-[#2a624b] bg-[#0b231a] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#e7cf9e] flex items-center gap-1.5">
                        <Cloud className="w-4 h-4 text-[#b7d9c5]" aria-hidden="true" />
                        Lupa Akun / Pindah HP? Pulihkan dari Server
                      </h3>
                      <p className="text-[11px] text-[#9eb2a7] mt-0.5">
                        Selama kamu pernah online minimal sekali, cari pakai{' '}
                        <span className="font-mono-num text-[#f2ece0]">@username</span> atau{' '}
                        <span className="font-mono-num text-[#f2ece0]">NGB-XXXXX</span>.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleCheckCloudAccount} className="flex gap-2">
                    <input
                      type="text"
                      value={cloudIdentifier}
                      onChange={(e) => {
                        setCloudIdentifier(e.target.value);
                        setCloudInfo(null);
                      }}
                      placeholder="Username atau User ID (misal NGB-AB12C)"
                      className="flex-1 min-h-[40px] rounded-lg border border-[#2a624b] bg-[#071812] px-3 text-xs text-[#f2ece0] placeholder:text-[#6f8f7d] focus:border-[#c69032] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={cloudChecking}
                      className="min-h-[40px] shrink-0 rounded-lg border border-[#c69032]/70 bg-[#2a1d11] px-3 text-xs font-bold text-[#e7cf9e] hover:bg-[#3a2818] disabled:opacity-50 cursor-pointer"
                    >
                      {cloudChecking ? 'Mencari...' : 'Cek Akun'}
                    </button>
                  </form>

                  {cloudInfo?.found ? (
                    <form
                      onSubmit={handleRecoverCloudAccount}
                      className="rounded-lg border border-[#214536] bg-[#071812] p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#f2ece0]">
                            {cloudInfo.displayName}{' '}
                            <span className="font-mono-num text-[#9eb2a7]">
                              (@{cloudInfo.username} • {cloudInfo.userId})
                            </span>
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          {cloudInfo.hasPin ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCloudMethod('PIN');
                                setCloudSecret('');
                              }}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                                cloudMethod === 'PIN'
                                  ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                                  : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c]'
                              }`}
                            >
                              Pakai PIN
                            </button>
                          ) : null}
                          {cloudInfo.recoveryQuestion ? (
                            <button
                              type="button"
                              onClick={() => {
                                setCloudMethod('RECOVERY');
                                setCloudSecret('');
                              }}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                                cloudMethod === 'RECOVERY'
                                  ? 'bg-[#c69032] text-[#1a110b] border-[#c69032]'
                                  : 'bg-[#120b07] text-[#c7bfb0] border-[#3f291c]'
                              }`}
                            >
                              Pertanyaan Pemulihan
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {!cloudInfo.hasPin && !cloudInfo.recoveryQuestion ? (
                        <p className="text-[11px] text-[#f0b4ae]">
                          Akun ini tidak memasang PIN atau Pertanyaan Pemulihan. Gunakan Kode Backup{' '}
                          <span className="font-mono-num">NGB1:...</span> untuk keamanan.
                        </p>
                      ) : (
                        <>
                          {cloudMethod === 'RECOVERY' && cloudInfo.recoveryQuestion ? (
                            <p className="text-[11px] text-[#e7cf9e]">
                              Pertanyaan: <strong>{cloudInfo.recoveryQuestion}</strong>
                            </p>
                          ) : null}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type={cloudMethod === 'PIN' ? 'password' : 'text'}
                              inputMode={cloudMethod === 'PIN' ? 'numeric' : 'text'}
                              value={cloudSecret}
                              onChange={(e) => setCloudSecret(e.target.value)}
                              placeholder={
                                cloudMethod === 'PIN'
                                  ? 'Masukkan PIN akun'
                                  : 'Masukkan jawaban rahasia'
                              }
                              className="min-h-[38px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-xs text-[#f2ece0]"
                            />
                            {cloudMethod === 'RECOVERY' ? (
                              <input
                                type="password"
                                inputMode="numeric"
                                maxLength={6}
                                value={cloudNewPin}
                                onChange={(e) => setCloudNewPin(e.target.value)}
                                placeholder="PIN baru (opsional, 4–6 angka)"
                                className="min-h-[38px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-xs font-mono-num text-[#f2ece0]"
                              />
                            ) : null}
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={cloudRecovering}
                              className="min-h-[38px] rounded-lg bg-[#e0a42b] px-4 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] disabled:opacity-50 cursor-pointer"
                            >
                              {cloudRecovering ? 'Memulihkan...' : 'Pulihkan & Masuk'}
                            </button>
                          </div>
                        </>
                      )}
                    </form>
                  ) : null}
                </div>
              ) : null}

              {/* Import Backup Code */}
              <form
                onSubmit={handleImportSubmit}
                className="rounded-xl border border-[#3a261a] bg-[#140c08] p-3.5 space-y-2"
              >
                <span className="block text-xs font-bold text-[#e7cf9e]">
                  Pulihkan / Import Kode Akun (dari HP lain)
                </span>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder="Tempel kode NGB1:..."
                    className="flex-1 min-h-[40px] rounded-lg border border-[#3f291c] bg-[#120b07] px-3 text-xs font-mono-num text-[#f2ece0] placeholder:text-[#7c7364]"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-lg border border-[#614729] bg-[#291e12] px-3.5 text-xs font-bold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer shrink-0"
                  >
                    Import Akun
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
