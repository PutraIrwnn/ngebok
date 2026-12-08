import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ROOM_IDLE_TTL_MS,
  RoomManager,
  type ClientConnection,
} from '../../server/roomManager';
import { chooseBotOpeningMove, chooseBotTurnAction } from '../../src/engine/botAI';
import type { ServerWsMessage } from '../../src/network/protocol';

function createMockConn(id: string) {
  const messages: ServerWsMessage[] = [];
  const conn: ClientConnection = {
    id,
    send: (msg) => {
      messages.push(msg);
    },
  };
  return {
    conn,
    messages,
    latestRoom: () => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i]!;
        if (m.type === 'SESSION_JOINED' || m.type === 'ROOM_STATE') {
          return m.room;
        }
      }
      return null;
    },
  };
}

describe('RoomManager (Multiplayer Server)', () => {
  it('supports room create, join up to 4 seats, 5th-8th as Spectators, and rejects past capacity', () => {
    const manager = new RoomManager({ disableTimers: true });
    const c1 = createMockConn('c1');
    const c2 = createMockConn('c2');
    const c3 = createMockConn('c3');
    const c4 = createMockConn('c4');
    const c5 = createMockConn('c5');
    const c6 = createMockConn('c6');
    const c7 = createMockConn('c7');
    const c8 = createMockConn('c8');
    const c9 = createMockConn('c9');

    const created = manager.createRoom(c1.conn, {
      playerName: 'Putra',
      targetScore: 150,
      wildcardPointValue: 15,
      botSpeedMs: 900,
    });
    expect(created.seatId).toBe('p1');
    expect(c1.latestRoom()?.wildcardPointValue).toBe(15);
    expect(manager.getRoomCount()).toBe(1);

    const j2 = manager.joinRoom(c2.conn, { roomCode: created.roomCode, playerName: 'Budi' });
    const j3 = manager.joinRoom(c3.conn, { roomCode: created.roomCode, playerName: 'Sari' });
    const j4 = manager.joinRoom(c4.conn, { roomCode: created.roomCode, playerName: 'Raka' });
    expect([j2.seatId, j3.seatId, j4.seatId]).toEqual(['p2', 'p3', 'p4']);

    // 5th player joins as Spectator instead of being rejected
    const j5 = manager.joinRoom(c5.conn, { roomCode: created.roomCode, playerName: 'Ke5' });
    expect(j5.isSpectator).toBe(true);
    expect(j5.spectatorId).toBe('spec-1');
    expect(c5.latestRoom()?.isSpectator).toBe(true);
    expect(c5.latestRoom()?.spectators?.map((s) => s.name)).toEqual(['Ke5']);

    // Fill spectator bench (max 4 spectators) then 9th rejects
    manager.joinRoom(c6.conn, { roomCode: created.roomCode, playerName: 'Spec6' });
    manager.joinRoom(c7.conn, { roomCode: created.roomCode, playerName: 'Spec7' });
    manager.joinRoom(c8.conn, { roomCode: created.roomCode, playerName: 'Spec8' });

    expect(() =>
      manager.joinRoom(c9.conn, { roomCode: created.roomCode, playerName: 'Extra' })
    ).toThrow(/penuh/i);

    manager.disposeAll();
  });

  it('masks opponent hands & remainingDeck (anti-peek) and allows reconnect with sessionToken', () => {
    const manager = new RoomManager({ disableTimers: true });
    const host = createMockConn('c1');
    const guest = createMockConn('c2');

    const created = manager.createRoom(host.conn, {
      playerName: 'Putra',
      targetScore: 200,
      botSpeedMs: 900,
    });
    const joined = manager.joinRoom(guest.conn, {
      roomCode: created.roomCode,
      playerName: 'Dewi',
    });

    manager.startMatch('c1');

    const raw = manager.getRoomRawState(created.roomCode)!;
    expect(raw.players[0]!.isBot).toBe(false);
    expect(raw.players[1]!.isBot).toBe(false);
    expect(raw.players[2]!.isBot).toBe(true);
    expect(raw.players[3]!.isBot).toBe(true);

    const hostSnap = host.latestRoom()!;
    const guestSnap = guest.latestRoom()!;
    expect(hostSnap.gameState!.remainingDeck).toEqual([]);
    expect(guestSnap.gameState!.remainingDeck).toEqual([]);

    // Host sees own real 21 cards, while Guest's cards are masked
    expect(hostSnap.gameState!.players[0]!.hand).toEqual(raw.players[0]!.hand);
    expect(hostSnap.gameState!.players[1]!.hand).toHaveLength(21);
    expect(hostSnap.gameState!.players[1]!.hand[0]!.id).toMatch(/^hidden-p2-h-/);
    expect(hostSnap.gameState!.players[1]!.hand).not.toEqual(raw.players[1]!.hand);

    // Guest sees own real 21 cards, while Host's cards are masked
    expect(guestSnap.gameState!.players[1]!.hand).toEqual(raw.players[1]!.hand);
    expect(guestSnap.gameState!.players[0]!.hand[0]!.id).toMatch(/^hidden-p1-h-/);

    // Guest disconnects & reconnects on a new socket with sessionToken
    manager.handleDisconnect('c2');
    expect(host.latestRoom()!.seats[1]!.status).toBe('HUMAN_OFFLINE');

    const guestRejoined = createMockConn('c2-re');
    manager.reconnectRoom(guestRejoined.conn, {
      roomCode: created.roomCode,
      seatId: joined.seatId,
      sessionToken: joined.sessionToken,
    });
    expect(guestRejoined.latestRoom()!.yourSeatId).toBe('p2');
    expect(guestRejoined.latestRoom()!.gameState!.players[1]!.hand).toEqual(raw.players[1]!.hand);

    manager.disposeAll();
  });

  it('auto-purges rooms when empty or idle past 15 minutes to protect VPS RAM', () => {
    let clock = 1_000_000;
    const manager = new RoomManager({
      now: () => clock,
      idleTtlMs: DEFAULT_ROOM_IDLE_TTL_MS,
      emptyGraceMs: 30_000,
      disableTimers: true,
    });

    const host = createMockConn('c1');
    manager.createRoom(host.conn, {
      playerName: 'Putra',
      targetScore: 150,
      botSpeedMs: 900,
    });
    expect(manager.getRoomCount()).toBe(1);

    // Idle for 14 minutes -> still alive
    clock += 14 * 60 * 1000;
    expect(manager.sweepExpiredRooms()).toBe(0);
    expect(manager.getRoomCount()).toBe(1);

    // Idle reaches 15 minutes -> room purged and client notified
    clock += 60 * 1000;
    expect(manager.sweepExpiredRooms()).toBe(1);
    expect(manager.getRoomCount()).toBe(0);
    expect(host.messages.some((m) => m.type === 'ROOM_CLOSED')).toBe(true);

    // Disconnect grace test: create another room, start match, disconnect all humans
    const c2 = createMockConn('c2');
    const r2 = manager.createRoom(c2.conn, {
      playerName: 'Host',
      targetScore: 150,
      botSpeedMs: 900,
    });
    manager.startMatch('c2');
    manager.handleDisconnect('c2');

    clock += 10_000;
    expect(manager.sweepExpiredRooms()).toBe(0); // Still in 30s grace
    expect(manager.getRoomCount()).toBe(1);

    clock += 21_000;
    expect(manager.sweepExpiredRooms()).toBe(1); // Grace elapsed -> purged
    expect(manager.getRoomCount()).toBe(0);
    expect(manager.getRoomRawState(r2.roomCode)).toBeNull();
  });

  it('broadcasts valid emotes, updates voice state (OPEN_MIC / PTT), and relays WebRTC signals to target peer', () => {
    const manager = new RoomManager({ disableTimers: true });
    const host = createMockConn('c1');
    const guest = createMockConn('c2');

    const created = manager.createRoom(host.conn, {
      playerName: 'Putra',
      targetScore: 150,
      botSpeedMs: 900,
    });
    manager.joinRoom(guest.conn, { roomCode: created.roomCode, playerName: 'Dewi' });

    // 1. Send emote -> broadcast to both peers
    manager.handleSendEmote('c1', 'fire');
    expect(
      guest.messages.some(
        (m) => m.type === 'EMOTE_BROADCAST' && m.seatId === 'p1' && m.emoteId === 'fire'
      )
    ).toBe(true);

    // 2. Voice state -> updates seat snapshot
    manager.handleVoiceState('c2', 'PTT', true);
    const hostSeat2 = host.latestRoom()!.seats.find((s) => s.seatId === 'p2')!;
    expect(hostSeat2.voiceMode).toBe('PTT');
    expect(hostSeat2.isSpeaking).toBe(true);

    // 3. WebRTC signal relay -> delivered only to target peer
    manager.handleRtcSignal('c1', 'p2', { kind: 'offer', sdp: 'v=0-fake-sdp' });
    expect(
      guest.messages.some(
        (m) =>
          m.type === 'RTC_SIGNAL' &&
          m.fromSeatId === 'p1' &&
          m.signal.kind === 'offer' &&
          m.signal.sdp === 'v=0-fake-sdp'
      )
    ).toBe(true);
    expect(host.messages.some((m) => m.type === 'RTC_SIGNAL')).toBe(false);

    manager.disposeAll();
  });

  it('registers player profiles by User ID, supports friend lookup/status, and delivers room invites', () => {
    const manager = new RoomManager({ disableTimers: true });
    const host = createMockConn('c1');
    const friend = createMockConn('c2');

    manager.registerProfile(host.conn, {
      userId: 'NGB-HOST1',
      displayName: 'Bang Putra',
      username: 'putra',
      avatarId: 'jawara',
      winRate: 60,
      roundsPlayed: 10,
    });
    manager.registerProfile(friend.conn, {
      userId: 'NGB-FRND2',
      displayName: 'Mas Budi',
      username: 'budi',
      avatarId: 'kopi',
      winRate: 40,
      roundsPlayed: 5,
    });

    const created = manager.createRoom(host.conn, {
      playerName: 'Bang Putra',
      avatarId: 'jawara',
      targetScore: 150,
      botSpeedMs: 900,
    });

    manager.lookupPlayer(friend.conn, 'NGB-HOST1');
    const lookupMsg = friend.messages.find((m) => m.type === 'LOOKUP_RESULT');
    expect(lookupMsg?.type).toBe('LOOKUP_RESULT');
    if (lookupMsg?.type === 'LOOKUP_RESULT') {
      expect(lookupMsg.player?.displayName).toBe('Bang Putra');
      expect(lookupMsg.player?.winRate).toBe(60);
      expect(lookupMsg.player?.online).toBe(true);
      expect(lookupMsg.player?.roomCode).toBe(created.roomCode);
    }

    manager.inviteFriendToRoom(host.conn, 'NGB-FRND2', created.roomCode);
    const inviteMsg = friend.messages.find((m) => m.type === 'FRIEND_INVITE');
    expect(inviteMsg).toMatchObject({
      type: 'FRIEND_INVITE',
      fromUserId: 'NGB-HOST1',
      fromName: 'Bang Putra',
      roomCode: created.roomCode,
    });

    manager.disposeAll();
  });

  it('auto-pilots disconnected or background/AFK seats with Bot AI and restores human control on reconnect/return', async () => {
    vi.useFakeTimers();
    try {
      const manager = new RoomManager({
        openingDealGraceMs: 50,
        disconnectBotGraceMs: 100,
        backgroundBotGraceMs: 100,
        turnAfkTimeoutMs: 5000,
        openingAfkTimeoutMs: 5000,
      });
      const host = createMockConn('c1');
      const guest = createMockConn('c2');

      const created = manager.createRoom(host.conn, {
        playerName: 'Putra',
        targetScore: 150,
        botSpeedMs: 300,
      });
      const joined = manager.joinRoom(guest.conn, {
        roomCode: created.roomCode,
        playerName: 'Dewi',
      });

      manager.startMatch('c1');
      await vi.advanceTimersByTimeAsync(150);

      // Guest disconnects mid-game (e.g. signal drop)
      manager.handleDisconnect('c2');
      await vi.advanceTimersByTimeAsync(150);

      const hostAfterDrop = host.latestRoom()!;
      const p2AfterDrop = hostAfterDrop.seats.find((s) => s.seatId === 'p2')!;
      expect(p2AfterDrop.status).toBe('HUMAN_OFFLINE');
      expect(p2AfterDrop.isBot).toBe(false);
      expect(p2AfterDrop.aiControlled).toBe(true);
      expect(p2AfterDrop.aiTakeoverReason).toBe('OFFLINE');

      // Advance time so Bot AI resolves Guest's Opening move automatically
      await vi.advanceTimersByTimeAsync(2500);
      const rawAfterAiOpen = manager.getRoomRawState(created.roomCode)!;
      const guestState = rawAfterAiOpen.players.find((p) => p.id === 'p2')!;
      expect(guestState.hasOpened || guestState.isBute).toBe(true);

      // Guest reconnects cleanly and regains manual control
      const guestRejoined = createMockConn('c2-re');
      manager.reconnectRoom(guestRejoined.conn, {
        roomCode: created.roomCode,
        seatId: joined.seatId,
        sessionToken: joined.sessionToken,
      });
      const rejoinedSnap = guestRejoined.latestRoom()!;
      const rejoinedP2 = rejoinedSnap.seats.find((s) => s.seatId === 'p2')!;
      expect(rejoinedP2.status).toBe('HUMAN_ONLINE');
      expect(rejoinedP2.aiControlled).toBe(false);

      // Host switches to another app (visibility hidden -> PLAYER_PRESENCE active: false)
      manager.handlePlayerPresence('c1', false);
      await vi.advanceTimersByTimeAsync(150);
      const guestViewHostAfk = guestRejoined.latestRoom()!.seats.find((s) => s.seatId === 'p1')!;
      expect(guestViewHostAfk.aiControlled).toBe(true);
      expect(guestViewHostAfk.aiTakeoverReason).toBe('AFK');

      // Host returns to game (PLAYER_PRESENCE active: true)
      manager.handlePlayerPresence('c1', true);
      const hostBack = host.latestRoom()!.seats.find((s) => s.seatId === 'p1')!;
      expect(hostBack.aiControlled).toBe(false);
      expect(hostBack.aiTakeoverReason).toBeNull();

      // Calling reconnectRoom with unknown room sends ROOM_CLOSED instead of infinite loop
      const orphan = createMockConn('c-orphan');
      manager.reconnectRoom(orphan.conn, {
        roomCode: 'ZZZZZ',
        seatId: 'p1',
        sessionToken: 'bad',
      });
      expect(orphan.messages.some((m) => m.type === 'ROOM_CLOSED')).toBe(true);

      manager.disposeAll();
    } finally {
      vi.useRealTimers();
    }
  });

  it('pushes real-time incoming friend requests and updates both accounts upon confirmation', () => {
    const manager = new RoomManager({ disableTimers: true });
    const c1 = createMockConn('c1');
    const c2 = createMockConn('c2');

    manager.syncAccount(c1.conn, {
      userId: 'NGB-REQ1',
      username: 'rina_one',
      displayName: 'Mbak Rina',
      avatarId: 'hijab',
      stats: { roundsPlayed: 5, pureWins: 3, rtCrowns: 1, buteCount: 0, bestRoundDelta: -50 },
      friends: [],
    });
    manager.syncAccount(c2.conn, {
      userId: 'NGB-REQ2',
      username: 'doni_two',
      displayName: 'Mas Doni',
      avatarId: 'jawara',
      stats: { roundsPlayed: 2, pureWins: 1, rtCrowns: 0, buteCount: 0, bestRoundDelta: -10 },
      friends: [],
    });

    // Rina sends friend request to @doni_two
    manager.handleSendFriendRequest(c1.conn, {
      fromUserId: 'NGB-REQ1',
      targetIdentifier: '@doni_two',
    });

    const latestForDoni = [...c2.messages]
      .reverse()
      .find((m) => m.type === 'FRIEND_STATE');
    expect(latestForDoni?.type).toBe('FRIEND_STATE');
    if (latestForDoni?.type === 'FRIEND_STATE') {
      expect(latestForDoni.incomingRequests.map((r) => r.userId)).toEqual(['NGB-REQ1']);
      expect(latestForDoni.friends).toHaveLength(0);
    }

    // Doni confirms incoming request
    manager.handleRespondFriendRequest(c2.conn, {
      userId: 'NGB-REQ2',
      requesterUserId: 'NGB-REQ1',
      accept: true,
    });

    const latestForRinaAfter = [...c1.messages]
      .reverse()
      .find((m) => m.type === 'FRIEND_STATE');
    const latestForDoniAfter = [...c2.messages]
      .reverse()
      .find((m) => m.type === 'FRIEND_STATE');

    expect(latestForRinaAfter?.type).toBe('FRIEND_STATE');
    if (latestForRinaAfter?.type === 'FRIEND_STATE') {
      expect(latestForRinaAfter.friends.map((f) => f.userId)).toEqual(['NGB-REQ2']);
      expect(latestForRinaAfter.outgoingRequests).toHaveLength(0);
    }
    expect(latestForDoniAfter?.type).toBe('FRIEND_STATE');
    if (latestForDoniAfter?.type === 'FRIEND_STATE') {
      expect(latestForDoniAfter.friends.map((f) => f.userId)).toEqual(['NGB-REQ1']);
      expect(latestForDoniAfter.incomingRequests).toHaveLength(0);
    }

    // Online presence & room invite checks: Rina creates room while Doni is connected on Online tab -> Rina invites Doni -> rejects duplicate invite after Doni joins
    const room = manager.createRoom(c1.conn, {
      playerName: 'Mbak Rina',
      targetScore: 150,
      botSpeedMs: 900,
    });
    manager.inviteFriendToRoom(c1.conn, 'NGB-REQ2', room.roomCode);
    const invite = c2.messages.find(
      (m) => m.type === 'FRIEND_INVITE' && m.roomCode === room.roomCode
    );
    expect(invite).toBeTruthy();

    manager.joinRoom(c2.conn, { roomCode: room.roomCode, playerName: 'Mas Doni' });
    expect(() => manager.inviteFriendToRoom(c1.conn, 'NGB-REQ2', room.roomCode)).toThrow(
      /sudah berada di dalam room/i
    );

    manager.disposeAll();
  });

  it('exposes seat userId & public stats, broadcasts THROW_TOMATO, and extends AFK timer on PLAYER_ACTIVITY', async () => {
    vi.useFakeTimers();
    try {
      const manager = new RoomManager({
        openingDealGraceMs: 50,
        disconnectBotGraceMs: 100,
        backgroundBotGraceMs: 200,
        openingAfkTimeoutMs: 1000,
        turnAfkTimeoutMs: 1000,
      });
      const host = createMockConn('h1');
      const guest = createMockConn('g1');

      manager.syncAccount(host.conn, {
        userId: 'NGB-AA101',
        username: 'host_pro',
        displayName: 'Host Pro',
        avatarId: 'cap',
        bio: 'Fokus Backend',
        stats: { roundsPlayed: 15, pureWins: 7, rtCrowns: 2, buteCount: 1, bestRoundDelta: -50 },
        friends: [],
      });
      manager.syncAccount(guest.conn, {
        userId: 'NGB-BB202',
        username: 'guest_pro',
        displayName: 'Guest Pro',
        avatarId: 'kopi',
        bio: 'Suka Ngebok',
        stats: { roundsPlayed: 8, pureWins: 4, rtCrowns: 0, buteCount: 2, bestRoundDelta: -25 },
        friends: [],
      });

      const created = manager.createRoom(host.conn, {
        playerName: 'Host Pro',
        userId: 'NGB-AA101',
        username: 'host_pro',
        targetScore: 150,
        botSpeedMs: 300,
      });
      manager.joinRoom(guest.conn, {
        roomCode: created.roomCode,
        playerName: 'Guest Pro',
        userId: 'NGB-BB202',
        username: 'guest_pro',
      });

      // Seats carry userId & username for inline Add Friend and Profile Inspection
      const lobby = host.latestRoom()!;
      expect(lobby.seats.find((s) => s.seatId === 'p2')?.userId).toBe('NGB-BB202');
      expect(lobby.seats.find((s) => s.seatId === 'p2')?.username).toBe('guest_pro');

      // lookupPlayer returns enriched bio & full stats even via direct lookup
      manager.lookupPlayer(host.conn, 'NGB-BB202');
      const lookupMsg = host.messages.find((m) => m.type === 'LOOKUP_RESULT');
      expect(lookupMsg?.type).toBe('LOOKUP_RESULT');
      if (lookupMsg?.type === 'LOOKUP_RESULT') {
        expect(lookupMsg.player?.bio).toBe('Suka Ngebok');
        expect(lookupMsg.player?.stats?.pureWins).toBe(4);
      }

      // Throw tomato broadcasts target to everyone in room
      manager.handleThrowTomato('h1', 'p2');
      const tomatoMsg = guest.messages.find((m) => m.type === 'TOMATO_THROWN');
      expect(tomatoMsg).toMatchObject({
        type: 'TOMATO_THROWN',
        fromSeatId: 'p1',
        targetSeatId: 'p2',
        fromName: 'Host Pro',
        targetName: 'Guest Pro',
      });

      // Active thinking heartbeat prevents AFK takeover while sorting/picking cards
      manager.startMatch('h1');
      await vi.advanceTimersByTimeAsync(700);
      manager.handlePlayerActivity('h1');
      await vi.advanceTimersByTimeAsync(600);
      expect(host.latestRoom()!.seats.find((s) => s.seatId === 'p1')?.aiControlled).toBe(false);

      manager.disposeAll();
    } finally {
      vi.useRealTimers();
    }
  });

  it('supports Tongkrongan Extreme bots online, Spectator anti-peek + chat/tomato, Kalah Gantian rotation, and turn timer', () => {
    let clock = 5_000_000;
    const manager = new RoomManager({ disableTimers: true, now: () => clock });
    const c1 = createMockConn('c1');
    const c2 = createMockConn('c2');
    const c3 = createMockConn('c3');
    const c4 = createMockConn('c4');
    const c5 = createMockConn('c5');

    const created = manager.createRoom(c1.conn, {
      playerName: 'Putra',
      targetScore: 150,
      botSpeedMs: 900,
    });
    manager.setRoomBotMode('c1', 'TONGKRONGAN');
    const lobbyTongkrongan = c1.latestRoom()!;
    expect(lobbyTongkrongan.botMode).toBe('TONGKRONGAN');
    expect(lobbyTongkrongan.seats.find((s) => s.seatId === 'p2')?.botPersonaId).toBe('hazri');

    manager.joinRoom(c2.conn, { roomCode: created.roomCode, playerName: 'Dewi' });
    manager.joinRoom(c3.conn, { roomCode: created.roomCode, playerName: 'Raka' });
    manager.joinRoom(c4.conn, { roomCode: created.roomCode, playerName: 'Andi' });
    const spec = manager.joinRoom(c5.conn, { roomCode: created.roomCode, playerName: 'BimaKe5' });
    expect(spec.isSpectator).toBe(true);

    manager.startMatch('c1');
    const specSnap = c5.latestRoom()!;
    expect(specSnap.turnStartedAt).toBe(5_000_000);
    // Spectators cannot peek at ANY player's hand
    for (const pl of specSnap.gameState!.players) {
      expect(pl.hand[0]!.id).toMatch(/^hidden-p\d-h-/);
    }

    // Spectator sends free text chat and throws tomato at p2
    manager.handleSendChat('c5', '  Cepetan jalan woy!  ');
    const chatBroadcast = c2.messages.find((m) => m.type === 'CHAT_BROADCAST');
    expect(chatBroadcast).toMatchObject({
      type: 'CHAT_BROADCAST',
      senderId: 'spec-1',
      senderName: 'BimaKe5',
      isSpectator: true,
      text: 'Cepetan jalan woy!',
    });

    clock += 1000;
    manager.handleThrowTomato('c5', 'p2');
    expect(c2.messages.some((m) => m.type === 'TOMATO_THROWN' && m.fromSeatId === 'spec-1')).toBe(
      true
    );
    expect(
      c1.latestRoom()?.nightRecap?.participants.find((p) => p.name === 'Dewi')?.tomatoesReceived
    ).toBeUndefined(); // NIGHT_RECAP broadcasts on ROOM_STATE updates

    // Play out the round legally with bot AI helper until ROUND_OVER
    const connBySeat: Record<string, string> = { p1: 'c1', p2: 'c2', p3: 'c3', p4: 'c4' };
    for (let step = 0; step < 4; step++) {
      const st = manager.getRoomRawState(created.roomCode)!;
      if (st.phase !== 'OPENING') break;
      const p = st.players[step]!;
      const dec = chooseBotOpeningMove(p.hand);
      if (dec.type === 'BUTE') {
        manager.handleDeclareBute(connBySeat[p.id]!);
      } else {
        manager.handleOpenRun(connBySeat[p.id]!, dec.cardIds, dec.startVal);
      }
    }
    clock += 5000;
    let safety = 0;
    while (manager.getRoomRawState(created.roomCode)!.phase === 'PLAYING' && safety++ < 300) {
      const st = manager.getRoomRawState(created.roomCode)!;
      const active = st.players[st.currentTurnIndex]!;
      const act = chooseBotTurnAction(st, active.id);
      manager.handleTurnAction(connBySeat[active.id]!, act);
    }
    expect(c1.latestRoom()?.gameState?.phase).toBe('ROUND_OVER');
    expect(c1.latestRoom()?.nightRecap?.roundsCompleted).toBe(1);
    expect(c1.latestRoom()?.nightRecap?.participants.find((p) => p.name === 'Dewi')?.tomatoesReceived).toBe(1);
    expect(c1.latestRoom()?.turnStartedAt).toBe(5_006_000);

    // Manually set distinct totalScore so p4 is clearly lowest rank (highest score)
    const raw = manager.getRoomRawState(created.roomCode)!;
    raw.players[0]!.totalScore = -50;
    raw.players[1]!.totalScore = 10;
    raw.players[2]!.totalScore = 20;
    raw.players[3]!.totalScore = 95;

    manager.rotateLoserAndStartMatch('c1');
    const afterRotateHost = c1.latestRoom()!;
    expect(afterRotateHost.gameState?.phase).toBe('OPENING');
    expect(afterRotateHost.seats.find((s) => s.seatId === 'p4')?.name).toBe('BimaKe5');
    expect(afterRotateHost.spectators?.map((s) => s.name)).toEqual(['Andi']);
    expect(afterRotateHost.nightRecap?.rotationCount).toBe(1);

    manager.disposeAll();
  });
});
