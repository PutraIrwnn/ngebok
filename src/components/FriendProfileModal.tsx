import { useEffect, useState } from 'react';
import {
  Check,
  Crown,
  Loader2,
  Radio,
  Send,
  ShieldAlert,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type { PublicPlayerDirectoryEntry } from '../network/protocol';
import { getWinRateTier, type AvatarId, type PlayerProfile } from '../profile/profileStore';
import { PlayerAvatar } from './PlayerAvatar';

export interface InspectablePlayerTarget {
  userId?: string;
  displayName: string;
  username?: string;
  avatarId?: AvatarId;
  winRate?: number;
  roundsPlayed?: number;
  online?: boolean;
  roomCode?: string | null;
}

interface FriendProfileModalProps {
  target: InspectablePlayerTarget | null;
  onClose: () => void;
  activeProfile: PlayerProfile | null;
  onlineLobbyRoomCode?: string | null;
  onInspectPlayer?: (identifier: string) => Promise<PublicPlayerDirectoryEntry | null>;
  onSendFriendRequest?: (targetIdentifier: string) => Promise<string>;
  onRespondFriendRequest?: (requesterUserId: string, accept: boolean) => Promise<string>;
  onCancelFriendRequest?: (targetUserId: string) => Promise<string>;
  onRemoveFriend?: (userId: string) => void;
  onInviteFriend?: (targetUserId: string) => void;
  onJoinFriendRoom?: (roomCode: string) => void;
}

export function FriendProfileModal({
  target,
  onClose,
  activeProfile,
  onlineLobbyRoomCode = null,
  onInspectPlayer,
  onSendFriendRequest,
  onRespondFriendRequest,
  onCancelFriendRequest,
  onRemoveFriend,
  onInviteFriend,
  onJoinFriendRoom,
}: FriendProfileModalProps) {
  const [liveDetails, setLiveDetails] = useState<PublicPlayerDirectoryEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const lookupKey = target?.userId || (target?.username ? `@${target.username}` : '');

  useEffect(() => {
    if (!target) return;
    setLiveDetails(null);
    setFetchError(null);
    setActionNotice(null);
    setActionError(null);

    if (!lookupKey || !onInspectPlayer) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    onInspectPlayer(lookupKey)
      .then((res) => {
        if (cancelled) return;
        setLiveDetails(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchError(
          err instanceof Error ? err.message : 'Gagal memuat detail profil dari server.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target, lookupKey, onInspectPlayer]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const shownUserId = liveDetails?.userId ?? target.userId;
  const shownName = liveDetails?.displayName ?? target.displayName;
  const shownUsername = liveDetails?.username ?? target.username;
  const shownAvatar: AvatarId = liveDetails?.avatarId ?? target.avatarId ?? 'cap';
  const shownBio = liveDetails?.bio;
  const shownStats = liveDetails?.stats;
  const shownWr = liveDetails?.winRate ?? target.winRate ?? 0;
  const shownRounds = shownStats?.roundsPlayed ?? liveDetails?.roundsPlayed ?? target.roundsPlayed;
  const shownOnline = liveDetails?.online ?? Boolean(target.online);
  const shownRoomCode = liveDetails?.roomCode ?? target.roomCode ?? null;
  const tier = getWinRateTier(shownWr, shownRounds ?? 0);

  const isSelf = Boolean(activeProfile && shownUserId && activeProfile.userId === shownUserId);
  const isFriend = Boolean(
    activeProfile && shownUserId && activeProfile.friends.some((f) => f.userId === shownUserId)
  );
  const isIncoming = Boolean(
    activeProfile &&
      shownUserId &&
      activeProfile.incomingFriendRequests?.some((r) => r.userId === shownUserId)
  );
  const isOutgoing = Boolean(
    activeProfile &&
      shownUserId &&
      activeProfile.outgoingFriendRequests?.some((r) => r.userId === shownUserId)
  );

  const runAction = async (fn: () => Promise<string>) => {
    setActionBusy(true);
    setActionNotice(null);
    setActionError(null);
    try {
      const msg = await fn();
      setActionNotice(msg);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memproses aksi.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Profil ${shownName}`}
      data-testid="friend-profile-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[90dvh] rounded-2xl border border-[#785c3a] bg-[#1a110c] text-[#f2ece0] shadow-2xl overflow-hidden flex flex-col">
        {/* Top Bar */}
        <div className="bg-[#124232] px-4 py-3.5 border-b border-[#529274]/40 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar
              playerId="p1"
              avatarId={shownAvatar}
              size="md"
              isActive={shownOnline}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[#fbf8f1] truncate">
                  {shownName}
                </h2>
                {shownOnline ? (
                  <span className="inline-flex items-center gap-1 rounded bg-[#233a18] border border-[#529274] px-1.5 py-0.5 text-[10px] font-bold text-[#d4f0c0]">
                    <Radio className="w-2.5 h-2.5" aria-hidden="true" />
                    {shownRoomCode ? `Room ${shownRoomCode}` : 'Online'}
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] font-mono-num text-emerald-100/85 truncate">
                {shownUserId ?? 'Pemain Tamu'}
                {shownUsername ? ` · @${shownUsername}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="close-friend-profile-btn"
            aria-label="Tutup profil pemain"
            className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 p-2 rounded-lg text-emerald-100 hover:bg-black/25 flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a42b]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {loading ? (
            <div className="flex items-center gap-2 rounded-xl border border-[#3a261a] bg-[#140c08] px-3 py-2.5 text-xs text-[#dfd1b5]">
              <Loader2 className="w-4 h-4 animate-spin text-[#e0a42b] shrink-0" aria-hidden="true" />
              <span>Memuat statistik lengkap dari server...</span>
            </div>
          ) : null}

          {fetchError ? (
            <div className="rounded-xl border border-[#785c3a] bg-[#221610] px-3 py-2 text-xs text-[#dfd1b5]">
              {fetchError} Menampilkan data terakhir yang tersimpan.
            </div>
          ) : null}

          {actionError ? (
            <div className="rounded-xl border border-[#a84c42] bg-[#361715] px-3 py-2 text-xs text-[#f0b4ae] font-semibold">
              {actionError}
            </div>
          ) : null}

          {actionNotice ? (
            <div className="rounded-xl border border-[#529274] bg-[#112c21] px-3 py-2 text-xs text-[#c6dfd0] font-semibold">
              {actionNotice}
            </div>
          ) : null}

          {/* Bio & Tier */}
          <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-[#c7bfb0]">Gelar &amp; Catatan</span>
              {shownRounds !== undefined ? (
                <span className="rounded bg-[#261912] border border-[#785c3a] px-2 py-0.5 text-[11px] font-bold text-[#e7cf9e]">
                  {tier}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[#f2ece0] leading-relaxed">
              {shownBio?.trim() ? shownBio : 'Belum menulis motto meja.'}
            </p>
          </div>

          {/* Stats */}
          {shownUserId ? (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-2.5 text-center">
                <span className="block text-[10px] text-[#c7bfb0]">Winrate</span>
                <strong className="font-mono-num text-base font-extrabold text-[#e7cf9e]">
                  {shownWr}%
                </strong>
              </div>
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-2.5 text-center">
                <span className="block text-[10px] text-[#c7bfb0]">Total Ronde</span>
                <strong className="font-mono-num text-base font-extrabold text-[#f2ece0]">
                  {shownRounds ?? '-'}
                </strong>
              </div>
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-2.5 text-center">
                <span className="inline-flex items-center justify-center gap-1 text-[10px] text-[#c7bfb0]">
                  <Trophy className="w-3 h-3 text-[#d4a03f]" aria-hidden="true" />
                  Menang
                </span>
                <strong className="block font-mono-num text-base font-extrabold text-[#b7d9c5]">
                  {shownStats ? shownStats.pureWins : '-'}
                </strong>
              </div>
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-2.5 text-center">
                <span className="inline-flex items-center justify-center gap-1 text-[10px] text-[#c7bfb0]">
                  <Crown className="w-3 h-3 text-[#d4a03f]" aria-hidden="true" />
                  Ketua RT
                </span>
                <strong className="block font-mono-num text-base font-extrabold text-[#f2ece0]">
                  {shownStats ? `${shownStats.rtCrowns}x` : '-'}
                </strong>
              </div>
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-2.5 text-center">
                <span className="inline-flex items-center justify-center gap-1 text-[10px] text-[#c7bfb0]">
                  <ShieldAlert className="w-3 h-3 text-[#f0b4ae]" aria-hidden="true" />
                  Bute
                </span>
                <strong className="block font-mono-num text-base font-extrabold text-[#f0b4ae]">
                  {shownStats ? `${shownStats.buteCount}x` : '-'}
                </strong>
              </div>
              <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-2.5 text-center">
                <span className="block text-[10px] text-[#c7bfb0]">Terbaik</span>
                <strong className="font-mono-num text-base font-extrabold text-[#b7d9c5]">
                  {shownStats && shownStats.bestRoundDelta !== null
                    ? `${shownStats.bestRoundDelta > 0 ? `+${shownStats.bestRoundDelta}` : shownStats.bestRoundDelta}p`
                    : '-'}
                </strong>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#3a261a] bg-[#140c08] p-3 text-xs text-[#c7bfb0]">
              Pemain ini sedang bermain sebagai tamu (belum login akun NGEBOK), sehingga belum memiliki ID atau statistik akun terdaftar.
            </div>
          )}

          {/* Relationship / Room Actions */}
          <div className="pt-1 flex flex-wrap items-center gap-2">
            {isSelf ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#529274] bg-[#112c21] px-3 py-2 text-xs font-bold text-[#c6dfd0]">
                <UserCheck className="w-4 h-4" aria-hidden="true" />
                Ini Akun Kamu
              </span>
            ) : !shownUserId ? null : !activeProfile ? (
              <p className="text-xs text-[#dfd1b5]">
                Masuk ke akunmu dulu untuk menambah teman atau mengundang mabar.
              </p>
            ) : isFriend ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#529274] bg-[#112c21] px-3 py-2 text-xs font-bold text-[#b7d9c5]">
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Teman Terkonfirmasi
                </span>
                {onlineLobbyRoomCode && shownOnline && onInviteFriend ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => {
                      onInviteFriend(shownUserId);
                      setActionNotice(
                        `Undangan mabar room ${onlineLobbyRoomCode} dikirim ke ${shownName}!`
                      );
                    }}
                    data-testid="friend-profile-invite-btn"
                    className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[#e0a42b] px-3.5 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    Undang Room
                  </button>
                ) : null}
                {shownRoomCode && onJoinFriendRoom ? (
                  <button
                    type="button"
                    onClick={() => {
                      onJoinFriendRoom(shownRoomCode);
                      onClose();
                    }}
                    className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#1e5a42] border border-[#529274] px-3.5 text-xs font-bold text-[#f2ece0] hover:bg-[#256d50] cursor-pointer"
                  >
                    Gabung Room {shownRoomCode}
                  </button>
                ) : null}
                {onRemoveFriend ? (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveFriend(shownUserId);
                      onClose();
                    }}
                    data-testid="friend-profile-remove-btn"
                    className="min-h-[44px] sm:min-h-[38px] ml-auto inline-flex items-center gap-1 rounded-lg border border-[#a84c42]/70 bg-[#2b1311] px-3 text-xs font-semibold text-[#f0b4ae] hover:bg-[#3e1b18] cursor-pointer"
                  >
                    <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                    Hapus Teman
                  </button>
                ) : null}
              </>
            ) : isIncoming && onRespondFriendRequest ? (
              <>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAction(() => onRespondFriendRequest(shownUserId, true))}
                  data-testid="friend-profile-accept-btn"
                  className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#e0a42b] px-4 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] disabled:opacity-60 cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Terima Pertemanan
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAction(() => onRespondFriendRequest(shownUserId, false))}
                  className="min-h-[44px] rounded-lg border border-[#a84c42]/70 bg-[#2b1311] px-4 text-xs font-bold text-[#f0b4ae] hover:bg-[#3e1b18] disabled:opacity-60 cursor-pointer"
                >
                  Tolak
                </button>
              </>
            ) : isOutgoing && onCancelFriendRequest ? (
              <div className="w-full flex items-center justify-between gap-2">
                <span className="text-xs text-[#e7cf9e] font-semibold">
                  Permintaan berteman menunggu konfirmasi
                </span>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAction(() => onCancelFriendRequest(shownUserId))}
                  className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-[#785c3a] bg-[#261912] px-3 text-xs font-bold text-[#e7cf9e] hover:bg-[#332219] disabled:opacity-60 cursor-pointer"
                >
                  Batalkan
                </button>
              </div>
            ) : onSendFriendRequest ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void runAction(() => onSendFriendRequest(shownUserId))}
                data-testid="friend-profile-add-btn"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#e0a42b] px-4 py-2 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                {actionBusy ? 'Mengirim Permintaan...' : 'Tambah Teman'}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
