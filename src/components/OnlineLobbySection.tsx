import { useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Crown,
  Eye,
  Flame,
  LogIn,
  LogOut,
  Play,
  PlusCircle,
  Radio,
  RefreshCw,
  Send,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BOT_PERSONAS } from '../engine/botPersonalities';
import type {
  OnlineRoomSnapshot,
  PublicPlayerDirectoryEntry,
  RoomBotMode,
} from '../network/protocol';
import type { WsConnectionStatus } from '../network/multiplayerClient';
import type { PlayerProfile } from '../profile/profileStore';
import type { InspectablePlayerTarget } from './FriendProfileModal';
import { PlayerAvatar } from './PlayerAvatar';

interface OnlineLobbySectionProps {
  wsUrl: string;
  onChangeWsUrl: (url: string) => void;
  wsStatus: WsConnectionStatus;
  onlineError: string | null;
  onlineRoom: OnlineRoomSnapshot | null;
  initialJoinCode: string;
  activeProfile?: PlayerProfile | null;
  friendLiveMap?: ReadonlyMap<string, PublicPlayerDirectoryEntry>;
  onCreateRoom: () => void;
  onJoinRoom: (roomCode: string) => void;
  onStartOnlineMatch: () => void;
  onLeaveRoom: () => void;
  onInviteFriend?: (targetUserId: string) => void;
  onRefreshFriends?: () => void;
  onOpenFriends?: () => void;
  onSendFriendRequest?: (targetIdentifier: string) => Promise<string>;
  onRespondFriendRequest?: (requesterUserId: string, accept: boolean) => Promise<string>;
  onViewPlayerProfile?: (target: InspectablePlayerTarget) => void;
  onSetRoomBotMode?: (botMode: RoomBotMode) => void;
  onSwapSpectatorSeat?: (spectatorId: string, targetSeatId?: 'p1' | 'p2' | 'p3' | 'p4') => void;
}

export function OnlineLobbySection({
  wsUrl,
  onChangeWsUrl,
  wsStatus,
  onlineError,
  onlineRoom,
  initialJoinCode,
  activeProfile = null,
  friendLiveMap,
  onCreateRoom,
  onJoinRoom,
  onStartOnlineMatch,
  onLeaveRoom,
  onInviteFriend,
  onRefreshFriends,
  onOpenFriends,
  onSendFriendRequest,
  onRespondFriendRequest,
  onViewPlayerProfile,
  onSetRoomBotMode,
  onSwapSpectatorSeat,
}: OnlineLobbySectionProps) {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [showServerInput, setShowServerInput] = useState(false);
  const [copied, setCopied] = useState(false);
  const [invitedFriendIds, setInvitedFriendIds] = useState<Record<string, boolean>>({});
  const [seatFriendBusy, setSeatFriendBusy] = useState<Record<string, boolean>>({});
  const [seatFriendNotice, setSeatFriendNotice] = useState<string | null>(null);

  const handleSeatAddFriend = async (userId: string, displayName: string) => {
    if (!onSendFriendRequest) return;
    setSeatFriendBusy((prev) => ({ ...prev, [userId]: true }));
    setSeatFriendNotice(null);
    try {
      const msg = await onSendFriendRequest(userId);
      setSeatFriendNotice(msg || `Permintaan berteman dikirim ke ${displayName}.`);
    } catch (err) {
      setSeatFriendNotice(err instanceof Error ? err.message : 'Gagal mengirim permintaan berteman.');
    } finally {
      setSeatFriendBusy((prev) => ({ ...prev, [userId]: false }));
    }
  };

  const handleSeatAcceptFriend = async (userId: string) => {
    if (!onRespondFriendRequest) return;
    setSeatFriendBusy((prev) => ({ ...prev, [userId]: true }));
    setSeatFriendNotice(null);
    try {
      const msg = await onRespondFriendRequest(userId, true);
      setSeatFriendNotice(msg || 'Pertemanan dikonfirmasi!');
    } catch (err) {
      setSeatFriendNotice(err instanceof Error ? err.message : 'Gagal menerima permintaan.');
    } finally {
      setSeatFriendBusy((prev) => ({ ...prev, [userId]: false }));
    }
  };

  const triggerInviteFriend = (userId: string) => {
    if (!onInviteFriend) return;
    onInviteFriend(userId);
    setInvitedFriendIds((prev) => ({ ...prev, [userId]: true }));
    window.setTimeout(() => {
      setInvitedFriendIds((prev) => {
        if (!prev[userId]) return prev;
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
    }, 3000);
  };

  const isConnecting = wsStatus === 'CONNECTING';

  const handleCopyInvite = async () => {
    if (!onlineRoom) return;
    const url = `${window.location.origin}/?room=${onlineRoom.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (onlineRoom && onlineRoom.status === 'LOBBY') {
    const isHost = !onlineRoom.isSpectator && onlineRoom.hostSeatId === onlineRoom.yourSeatId;
    const humanCount = onlineRoom.seats.filter((s) => !s.isBot).length;
    const spectators = onlineRoom.spectators ?? [];
    const botMode: RoomBotMode = onlineRoom.botMode ?? 'STANDARD';

    return (
      <div data-testid="online-waiting-room" className="space-y-3 compact-land:space-y-2">
        {/* Room Code & Share Link Header */}
        <div className="rounded-xl border border-[#2f5e48] bg-[#0c271d] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] text-[#b7d9c5] font-semibold flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#c69032]" aria-hidden="true" />
              Kode Room Mabar ({humanCount}/4 Pemain{spectators.length > 0 ? ` + ${spectators.length} Penonton` : ''})
            </span>
            <div
              data-testid="online-room-code"
              className="font-mono-num text-2xl compact-land:text-xl font-extrabold tracking-[0.2em] text-[#f2ece0] leading-tight"
            >
              {onlineRoom.roomCode}
            </div>
            <p className="text-[11px] text-[#c7bfb0] mt-0.5">
              Batas RT: <strong className="font-mono-num text-[#e7cf9e]">{onlineRoom.targetScore}</strong> • Poh/Joker:{' '}
              <strong className="font-mono-num text-[#e7cf9e]">{onlineRoom.wildcardPointValue}</strong> poin
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyInvite}
            data-testid="copy-invite-btn"
            className="min-h-[44px] compact-land:!min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[#614729] bg-[#291e12] px-3 py-1.5 text-xs font-bold text-[#e7cf9e] hover:bg-[#362717] cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#b7d9c5]" aria-hidden="true" />
                Link Disalin!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Salin Link
              </>
            )}
          </button>
        </div>

        {onlineRoom.isSpectator ? (
          <div
            data-testid="lobby-spectator-banner"
            className="rounded-xl border border-[#c69032] bg-[#2a1d11] px-3 py-2 text-xs font-semibold text-[#f3dfb6] flex items-center gap-2"
          >
            <Users className="w-4 h-4 text-[#e0a42b] shrink-0" aria-hidden="true" />
            <span>
              Kursi meja sudah penuh (4/4). Kamu di <strong>Bangku Penonton</strong> — tetap bisa Voice Chat, Kirim Emote, Lempar Tomat, &amp; giliran masuk via <strong>Kalah Gantian</strong>!
            </span>
          </div>
        ) : null}

        {/* Bot Mode Selector (Bot Biasa vs Squad Tongkrongan Extreme) */}
        <div className="rounded-xl border border-[#442d1f] bg-[#140c08] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#e7cf9e] inline-flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-[#e0a42b]" aria-hidden="true" />
            Pengisi Kursi Kosong:
          </span>
          {isHost && onSetRoomBotMode ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetRoomBotMode('STANDARD')}
                data-testid="lobby-botmode-standard"
                className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-bold cursor-pointer transition-colors ${
                  botMode === 'STANDARD'
                    ? 'border-[#529274] bg-[#16362a] text-[#e8f5ee]'
                    : 'border-[#3a261a] bg-[#1b110c] text-[#c7bfb0] hover:text-[#f2ece0]'
                }`}
              >
                Bot Biasa
              </button>
              <button
                type="button"
                onClick={() => onSetRoomBotMode('TONGKRONGAN')}
                data-testid="lobby-botmode-tongkrongan"
                className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-extrabold cursor-pointer transition-colors ${
                  botMode === 'TONGKRONGAN'
                    ? 'border-[#e05b4f] bg-[#4a1814] text-[#ffd7d2]'
                    : 'border-[#3a261a] bg-[#1b110c] text-[#c7bfb0] hover:text-[#f2ece0]'
                }`}
              >
                🔥 Squad Tongkrongan (Hazri/Yoga/Ikwan)
              </button>
            </div>
          ) : (
            <span
              data-testid="lobby-botmode-badge"
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                botMode === 'TONGKRONGAN'
                  ? 'border-[#e05b4f] bg-[#3b1512] text-[#ffd7d2]'
                  : 'border-[#529274] bg-[#123024] text-[#c6dfd0]'
              }`}
            >
              {botMode === 'TONGKRONGAN' ? '🔥 Squad Tongkrongan (Hazri dkk)' : 'Bot Biasa'}
            </span>
          )}
        </div>

        {/* 4 Seats Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {onlineRoom.seats.map((seat) => {
            const isYou = !onlineRoom.isSpectator && seat.seatId === onlineRoom.yourSeatId;
            const seatUserId = seat.userId;
            const isFriend = Boolean(
              activeProfile &&
                seatUserId &&
                activeProfile.friends.some((f) => f.userId === seatUserId)
            );
            const isIncoming = Boolean(
              activeProfile &&
                seatUserId &&
                activeProfile.incomingFriendRequests?.some((r) => r.userId === seatUserId)
            );
            const isOutgoing = Boolean(
              activeProfile &&
                seatUserId &&
                activeProfile.outgoingFriendRequests?.some((r) => r.userId === seatUserId)
            );
            const canAdd = Boolean(
              activeProfile &&
                seatUserId &&
                seatUserId !== activeProfile.userId &&
                !isFriend &&
                !isIncoming &&
                !isOutgoing &&
                onSendFriendRequest
            );
            const busy = Boolean(seatUserId && seatFriendBusy[seatUserId]);

            return (
              <div
                key={seat.seatId}
                data-testid={`lobby-seat-${seat.seatId}`}
                className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
                  !seat.isBot
                    ? isYou
                      ? 'border-[#c69032] bg-[#16362a]'
                      : 'border-[#2d5a46] bg-[#0e2a1f]'
                    : 'border-[#332219] bg-[#120b07]/70 opacity-85'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <PlayerAvatar
                    playerId={seat.seatId}
                    avatarId={seat.avatarId}
                    size="sm"
                    isActive={isYou}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="font-display font-bold text-xs text-[#f2ece0] truncate">
                        {seat.isBot
                          ? seat.botPersonaId && BOT_PERSONAS[seat.botPersonaId]
                            ? `${BOT_PERSONAS[seat.botPersonaId].seatName} ${BOT_PERSONAS[seat.botPersonaId].badgeEmoji}`
                            : `${seat.name} (Bot AI)`
                          : seat.name}
                      </span>
                      {seat.isHost ? (
                        <Crown className="w-3 h-3 text-[#d4a03f] shrink-0" aria-hidden="true" />
                      ) : null}
                    </div>
                    <span className="block text-[10px] text-[#c2cfc7] truncate">
                      {seat.isBot
                        ? seat.botPersonaId && BOT_PERSONAS[seat.botPersonaId]?.skillLabel
                          ? `Skill: ${BOT_PERSONAS[seat.botPersonaId].skillLabel}`
                          : 'Diisi Bot saat mulai'
                        : isYou
                          ? 'Kamu • Siap'
                          : seat.connected
                            ? 'Online • Siap'
                            : 'Offline'}
                    </span>
                  </div>
                </div>

                {!seat.isBot && !isYou ? (
                  <div className="flex items-center gap-1 shrink-0">
                    {seatUserId && onViewPlayerProfile ? (
                      <button
                        type="button"
                        onClick={() =>
                          onViewPlayerProfile({
                            userId: seatUserId,
                            displayName: seat.name,
                            username: seat.username,
                            avatarId: seat.avatarId,
                            online: seat.connected,
                            roomCode: onlineRoom.roomCode,
                          })
                        }
                        data-testid={`lobby-seat-profile-${seat.seatId}`}
                        title={`Lihat profil ${seat.name}`}
                        aria-label={`Lihat profil ${seat.name}`}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-md border border-[#529274]/60 bg-[#0b2017] px-2 text-[10px] font-bold text-[#c6dfd0] hover:bg-[#143728] cursor-pointer"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        Profil
                      </button>
                    ) : null}

                    {isFriend ? (
                      <span className="inline-flex items-center gap-0.5 rounded-md border border-[#529274] bg-[#123d2d] px-2 py-1 text-[10px] font-bold text-[#b7d9c5]">
                        <UserCheck className="w-3 h-3" aria-hidden="true" />
                        Teman
                      </span>
                    ) : isIncoming && seatUserId && onRespondFriendRequest ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSeatAcceptFriend(seatUserId)}
                        data-testid={`lobby-seat-accept-friend-${seat.seatId}`}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-md bg-[#e0a42b] px-2 text-[10px] font-extrabold text-[#1d120c] hover:bg-[#ebb340] disabled:opacity-60 cursor-pointer"
                      >
                        Terima
                      </button>
                    ) : isOutgoing ? (
                      <span className="rounded-md border border-[#785c3a] bg-[#261912] px-2 py-1 text-[10px] font-semibold text-[#e7cf9e]">
                        Terkirim
                      </span>
                    ) : canAdd && seatUserId ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSeatAddFriend(seatUserId, seat.name)}
                        data-testid={`lobby-seat-add-friend-${seat.seatId}`}
                        aria-label={`Add friend ${seat.name}`}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-md bg-[#c69032] px-2 text-[10px] font-extrabold text-[#1a110b] hover:bg-[#e0a42b] disabled:opacity-60 cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3" aria-hidden="true" />
                        {busy ? '...' : 'Add'}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {seatFriendNotice ? (
          <p className="rounded-lg border border-[#529274]/60 bg-[#102b20] px-3 py-1.5 text-[11px] font-semibold text-[#c6dfd0]">
            {seatFriendNotice}
          </p>
        ) : null}

        {spectators.length > 0 ? (
          <div
            data-testid="lobby-spectators-list"
            className="rounded-xl border border-[#785c3a] bg-[#160f0a] px-3 py-2 space-y-1.5"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-[#e7cf9e]">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#d4a03f]" aria-hidden="true" />
                Bangku Penonton ({spectators.length}) • Siap Kalah Gantian
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {spectators.map((sp) => {
                const isMeSpec = onlineRoom.yourSpectatorId === sp.spectatorId;
                return (
                  <div
                    key={sp.spectatorId}
                    data-testid={`lobby-spectator-${sp.spectatorId}`}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                      isMeSpec
                        ? 'border-[#c69032] bg-[#2a1d11] text-[#f9e5ba]'
                        : 'border-[#3a261a] bg-[#120b07] text-[#ede5d4]'
                    }`}
                  >
                    <PlayerAvatar playerId={sp.spectatorId} avatarId={sp.avatarId} size="sm" />
                    <span className="font-semibold">
                      {sp.name}
                      {isMeSpec ? ' (Kamu)' : ''}
                    </span>
                    {isHost && onSwapSpectatorSeat ? (
                      <button
                        type="button"
                        onClick={() => onSwapSpectatorSeat(sp.spectatorId)}
                        title={`Tukar ${sp.name} ke kursi pemain`}
                        data-testid={`lobby-swap-spec-${sp.spectatorId}`}
                        className="ml-1 inline-flex items-center gap-0.5 rounded bg-[#c69032] px-1.5 py-0.5 text-[10px] font-extrabold text-[#1a110b] hover:bg-[#e0a42b] cursor-pointer"
                      >
                        <ArrowLeftRight className="w-2.5 h-2.5" aria-hidden="true" />
                        Tukar Kursi
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Inline Invite Confirmed Friends Panel */}
        <div
          data-testid="lobby-invite-friends-panel"
          className="rounded-xl border border-[#785c3a] bg-[#120b07] px-3 py-2.5 space-y-2 compact-land:hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#e7cf9e] flex items-center gap-1.5">
              <Send className="w-3 h-3 text-[#d4a03f]" aria-hidden="true" />
              Undang Teman Online
            </span>
            <div className="flex items-center gap-2">
              {activeProfile && onRefreshFriends ? (
                <button
                  type="button"
                  onClick={onRefreshFriends}
                  data-testid="lobby-refresh-friends-btn"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b7d9c5] hover:text-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  Refresh
                </button>
              ) : null}
              {activeProfile && onOpenFriends ? (
                <button
                  type="button"
                  onClick={onOpenFriends}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#e7cf9e] hover:underline cursor-pointer"
                >
                  <UserPlus className="w-3 h-3" aria-hidden="true" />
                  Kelola Teman
                </button>
              ) : null}
            </div>
          </div>

          {!activeProfile ? (
            <p className="text-[11px] text-[#c7bfb0]">
              Masuk ke akunmu di pojok kanan atas untuk mengundang teman langsung ke room ini.
            </p>
          ) : activeProfile.friends.length === 0 ? (
            <p className="text-[11px] text-[#c7bfb0]">
              Belum ada teman di daftar. Tambahkan teman dulu agar bisa diundang sekali ketuk.
            </p>
          ) : (
            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
              {[...activeProfile.friends]
                .sort((a, b) => {
                  const aOn = friendLiveMap?.get(a.userId)?.online ? 1 : 0;
                  const bOn = friendLiveMap?.get(b.userId)?.online ? 1 : 0;
                  return bOn - aOn;
                })
                .map((friend) => {
                  const live = friendLiveMap?.get(friend.userId);
                  const isOnline = Boolean(live?.online);
                  const shownName = live?.displayName ?? friend.displayName;
                  const shownAvatar = live?.avatarId ?? friend.avatarId;
                  const friendRoom = live?.roomCode ?? null;
                  const inThisRoom = friendRoom === onlineRoom.roomCode;
                  const justSent = Boolean(invitedFriendIds[friend.userId]);

                  return (
                    <div
                      key={friend.userId}
                      data-testid={`lobby-friend-row-${friend.userId}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#3a261a] bg-[#1a110c] px-2.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onViewPlayerProfile?.({
                            userId: friend.userId,
                            displayName: shownName,
                            username: live?.username ?? friend.username,
                            avatarId: shownAvatar,
                            winRate: live?.winRate ?? friend.winRate,
                            roundsPlayed: live?.roundsPlayed ?? friend.roundsPlayed,
                            online: isOnline,
                            roomCode: friendRoom,
                          })
                        }
                        data-testid={`lobby-friend-profile-${friend.userId}`}
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:opacity-90"
                        title={`Lihat profil ${shownName}`}
                      >
                        <PlayerAvatar
                          playerId="p1"
                          avatarId={shownAvatar}
                          size="sm"
                          isActive={isOnline}
                        />
                        <div className="min-w-0">
                          <span className="block font-display text-xs font-bold text-[#f2ece0] truncate underline-offset-2 hover:underline">
                            {shownName}
                          </span>
                          <span
                            className={`block text-[10px] font-semibold ${
                              isOnline ? 'text-[#b7d9c5]' : 'text-[#9e9484]'
                            }`}
                          >
                            {inThisRoom
                              ? 'Sudah di room ini'
                              : friendRoom
                                ? `Di Room ${friendRoom}`
                                : isOnline
                                  ? 'Online · Siap diundang'
                                  : 'Offline'}
                          </span>
                        </div>
                      </button>

                      {inThisRoom ? (
                        <span className="rounded bg-[#123d2d] border border-[#529274] px-2 py-0.5 text-[10px] font-bold text-[#c6dfd0] shrink-0">
                          Di Room
                        </span>
                      ) : isOnline && onInviteFriend && humanCount + spectators.length < 8 ? (
                        <button
                          type="button"
                          onClick={() => triggerInviteFriend(friend.userId)}
                          data-testid={`lobby-invite-friend-${friend.userId}`}
                          className={`min-h-[38px] inline-flex items-center gap-1 rounded-lg px-2.5 text-xs font-extrabold cursor-pointer shrink-0 transition-colors ${
                            justSent
                              ? 'bg-[#123d2d] border border-[#529274] text-[#c6dfd0]'
                              : 'bg-[#c69032] text-[#1a110b] hover:bg-[#e0a42b]'
                          }`}
                        >
                          {justSent ? (
                            <>
                              <Check className="w-3 h-3" aria-hidden="true" />
                              Terkirim
                            </>
                          ) : (
                            <>
                              <Send className="w-3 h-3" aria-hidden="true" />
                              {humanCount >= 4 ? 'Undang Nonton' : 'Undang'}
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="text-[10px] font-semibold text-[#9e9484] px-1.5 shrink-0">
                          {humanCount + spectators.length >= 8 ? 'Penuh' : 'Offline'}
                        </span>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {onlineError ? (
          <p
            role="alert"
            className="text-xs text-red-200 bg-red-950/70 border border-red-800/70 rounded-lg px-3 py-2"
          >
            {onlineError}
          </p>
        ) : null}

        {/* Host Start vs Guest Wait Controls */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onLeaveRoom}
            data-testid="leave-room-btn"
            className="min-h-[44px] compact-land:!min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#442d1f] bg-[#261912] px-3.5 py-2 text-xs font-bold text-[#ede5d4] hover:bg-[#332219] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Keluar
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={onStartOnlineMatch}
              data-testid="online-start-match-btn"
              className="flex-1 min-h-[44px] compact-land:!min-h-[36px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#c69032] px-4 py-2 text-sm font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer shadow-md"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              Mulai Main Sekarang ({humanCount}/4)
            </button>
          ) : (
            <div className="flex-1 text-center text-xs font-semibold text-[#e7cf9e] py-2 rounded-lg bg-[#120b07] border border-[#3a261a]">
              Menunggu Host memulai permainan…
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="online-setup-panel" className="space-y-3 compact-land:space-y-2">
      {/* Create & Join Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={isConnecting}
          onClick={onCreateRoom}
          data-testid="create-room-btn"
          className="min-h-[46px] compact-land:!min-h-[38px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#c69032] px-4 py-2.5 text-sm font-extrabold text-[#1a110b] hover:bg-[#d49e3f] cursor-pointer disabled:opacity-60 shadow"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          {isConnecting ? 'Menghubungkan…' : 'Buat Room Baru'}
        </button>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            maxLength={6}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="Kode (mis. A7K2M)"
            data-testid="join-room-input"
            aria-label="Kode Room Mabar"
            className="flex-1 min-w-0 min-h-[46px] compact-land:!min-h-[38px] rounded-lg border border-[#442d1f] bg-[#120b07] px-3 text-sm font-mono-num font-bold tracking-wider uppercase text-[#f2ece0] placeholder:text-[#8b8273] placeholder:normal-case placeholder:tracking-normal focus:border-[#c69032] focus:outline-none"
          />
          <button
            type="button"
            disabled={isConnecting || joinCode.trim().length < 4}
            onClick={() => onJoinRoom(joinCode)}
            data-testid="join-room-btn"
            className="min-h-[46px] compact-land:!min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#34785b] bg-[#1e5a42] px-3.5 text-xs font-bold text-[#f2ece0] hover:bg-[#256d50] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            Gabung
          </button>
        </div>
      </div>

      {onlineError ? (
        <p
          role="alert"
          data-testid="online-error-banner"
          className="text-xs text-red-200 bg-red-950/70 border border-red-800/70 rounded-lg px-3 py-2"
        >
          {onlineError}
        </p>
      ) : null}

      {/* Compact Connection Status + Optional WS Endpoint Config */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c7bfb0]">
        <span className="inline-flex items-center gap-1.5">
          {wsStatus === 'CONNECTED' ? (
            <Wifi className="w-3.5 h-3.5 text-[#b7d9c5]" aria-hidden="true" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-[#8b8273]" aria-hidden="true" />
          )}
          2–4 pemain + hingga 4 penonton (Kalah Gantian) • Kursi kosong otomatis diisi Bot AI
        </span>
        <button
          type="button"
          onClick={() => setShowServerInput((v) => !v)}
          className="text-[#e7cf9e] hover:underline cursor-pointer"
        >
          {showServerInput ? 'Tutup Server URL' : 'Atur Server WS'}
        </button>
      </div>

      {showServerInput ? (
        <input
          type="text"
          value={wsUrl}
          onChange={(e) => onChangeWsUrl(e.target.value)}
          data-testid="ws-url-input"
          aria-label="Alamat Server WebSocket"
          placeholder="wss://ngebok.ptradev.my.id/ws"
          className="w-full min-h-[38px] rounded-lg border border-[#442d1f] bg-[#120b07] px-3 text-xs font-mono-num text-[#f2ece0] focus:border-[#c69032] focus:outline-none"
        />
      ) : null}
    </div>
  );
}
