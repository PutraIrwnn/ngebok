import crypto from 'node:crypto';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ClientWsMessage, ServerWsMessage } from '../src/network/protocol';
import { RoomManager, type ClientConnection } from './roomManager';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const SWEEP_INTERVAL_MS = 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

interface SocketWithAlive extends WebSocket {
  isAlive?: boolean;
}

export function startNgebokServer(port = PORT, host = HOST) {
  const manager = new RoomManager();

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      const mem = process.memoryUsage();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'ngebok-ws',
          rooms: manager.getRoomCount(),
          connections: manager.getConnectionCount(),
          rssMb: Math.round(mem.rss / 1024 / 1024),
          uptimeSec: Math.round(process.uptime()),
        })
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32 * 1024,
  });

  function sendJson(ws: WebSocket, msg: ServerWsMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  wss.on('connection', (rawWs) => {
    const ws = rawWs as SocketWithAlive;
    ws.isAlive = true;
    const connId = crypto.randomUUID();

    const conn: ClientConnection = {
      id: connId,
      send: (msg) => sendJson(ws, msg),
      close: () => ws.close(),
    };

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      let parsed: ClientWsMessage;
      try {
        parsed = JSON.parse(data.toString('utf8')) as ClientWsMessage;
      } catch {
        sendJson(ws, { type: 'ERROR', message: 'Format pesan tidak valid.' });
        return;
      }

      try {
        switch (parsed.type) {
          case 'PING':
            sendJson(ws, { type: 'PONG' });
            break;
          case 'CREATE_ROOM':
            manager.createRoom(conn, {
              playerName: parsed.playerName,
              avatarId: parsed.avatarId,
              userId: parsed.userId,
              username: parsed.username,
              targetScore: parsed.targetScore,
              wildcardPointValue: parsed.wildcardPointValue,
              botSpeedMs: parsed.botSpeedMs,
              botMode: parsed.botMode,
            });
            break;
          case 'JOIN_ROOM':
            manager.joinRoom(conn, {
              roomCode: parsed.roomCode,
              playerName: parsed.playerName,
              avatarId: parsed.avatarId,
              userId: parsed.userId,
              username: parsed.username,
            });
            break;
          case 'RECONNECT_ROOM':
            manager.reconnectRoom(conn, {
              roomCode: parsed.roomCode,
              seatId: parsed.seatId,
              spectatorId: parsed.spectatorId,
              sessionToken: parsed.sessionToken,
            });
            break;
          case 'SET_ROOM_BOT_MODE':
            manager.setRoomBotMode(connId, parsed.botMode);
            break;
          case 'SWAP_SPECTATOR_SEAT':
            manager.swapSpectatorSeat(connId, parsed.spectatorId, parsed.targetSeatId);
            break;
          case 'ROTATE_LOSER_MATCH':
            manager.rotateLoserAndStartMatch(connId);
            break;
          case 'LEAVE_ROOM':
            manager.leaveRoom(connId);
            break;
          case 'PLAYER_PRESENCE':
            manager.handlePlayerPresence(connId, Boolean(parsed.active));
            break;
          case 'PLAYER_ACTIVITY':
            manager.handlePlayerActivity(connId);
            break;
          case 'RESUME_CONTROL':
            manager.resumeHumanControl(connId);
            break;
          case 'START_MATCH':
            manager.startMatch(connId);
            break;
          case 'OPEN_RUN':
            manager.handleOpenRun(connId, parsed.cardIds, parsed.startVal);
            break;
          case 'DECLARE_BUTE':
            manager.handleDeclareBute(connId);
            break;
          case 'TURN_ACTION':
            manager.handleTurnAction(connId, parsed.action);
            break;
          case 'NEXT_ROUND':
            manager.handleNextRound(connId);
            break;
          case 'SEND_EMOTE':
            manager.handleSendEmote(connId, parsed.emoteId);
            break;
          case 'SEND_CHAT':
            manager.handleSendChat(connId, parsed.text);
            break;
          case 'THROW_TOMATO':
            manager.handleThrowTomato(connId, parsed.targetSeatId);
            break;
          case 'VOICE_STATE':
            manager.handleVoiceState(connId, parsed.voiceMode, parsed.isSpeaking);
            break;
          case 'RTC_SIGNAL':
            manager.handleRtcSignal(connId, parsed.toSeatId, parsed.signal);
            break;
          case 'REGISTER_PROFILE':
            manager.registerProfile(conn, {
              userId: parsed.userId,
              displayName: parsed.displayName,
              username: parsed.username,
              avatarId: parsed.avatarId,
              winRate: parsed.winRate,
              roundsPlayed: parsed.roundsPlayed,
            });
            break;
          case 'LOOKUP_PLAYER':
            manager.lookupPlayer(conn, parsed.userId);
            break;
          case 'GET_FRIENDS_STATUS':
            manager.getFriendsStatus(conn, parsed.userIds);
            break;
          case 'INVITE_FRIEND_TO_ROOM':
            manager.inviteFriendToRoom(conn, parsed.targetUserId, parsed.roomCode);
            break;
          case 'SYNC_ACCOUNT':
            manager.syncAccount(conn, parsed, true);
            break;
          case 'CHECK_RECOVERY_QUESTION':
            manager.checkRecoveryQuestion(conn, parsed.identifier);
            break;
          case 'RECOVER_ACCOUNT':
            manager.recoverAccount(conn, {
              identifier: parsed.identifier,
              method: parsed.method,
              secret: parsed.secret,
              newPin: parsed.newPin,
            });
            break;
          case 'GET_LEADERBOARD':
            manager.getLeaderboard(conn, parsed);
            break;
          case 'GET_FRIEND_STATE':
            manager.handleGetFriendState(conn, parsed.userId);
            break;
          case 'SEND_FRIEND_REQUEST':
            manager.handleSendFriendRequest(conn, {
              fromUserId: parsed.fromUserId,
              targetIdentifier: parsed.targetIdentifier,
              senderSnapshot: parsed.senderSnapshot,
            });
            break;
          case 'RESPOND_FRIEND_REQUEST':
            manager.handleRespondFriendRequest(conn, {
              userId: parsed.userId,
              requesterUserId: parsed.requesterUserId,
              accept: parsed.accept,
            });
            break;
          case 'CANCEL_FRIEND_REQUEST':
            manager.handleCancelFriendRequest(conn, {
              userId: parsed.userId,
              targetUserId: parsed.targetUserId,
            });
            break;
          case 'REMOVE_FRIEND':
            manager.handleRemoveFriend(conn, {
              userId: parsed.userId,
              friendUserId: parsed.friendUserId,
            });
            break;
          case 'ADMIN_LIST_ACCOUNTS':
            manager.handleAdminListAccounts(conn, {
              adminKey: parsed.adminKey,
              requesterUserId: parsed.requesterUserId,
              query: parsed.query,
            });
            break;
          case 'ADMIN_RESET_ACCOUNT_PIN':
            manager.handleAdminResetPin(conn, {
              adminKey: parsed.adminKey,
              requesterUserId: parsed.requesterUserId,
              targetIdentifier: parsed.targetIdentifier,
              newPin: parsed.newPin,
            });
            break;
          default:
            sendJson(ws, { type: 'ERROR', message: 'Perintah tidak dikenali.' });
        }
      } catch (err) {
        sendJson(ws, {
          type: 'ERROR',
          message: err instanceof Error ? err.message : 'Terjadi kesalahan pada server.',
        });
      }
    });

    ws.on('close', () => {
      manager.handleDisconnect(connId);
    });

    ws.on('error', () => {
      manager.handleDisconnect(connId);
    });
  });

  const sweepTimer = setInterval(() => {
    manager.sweepExpiredRooms();
  }, SWEEP_INTERVAL_MS);

  const heartbeatTimer = setInterval(() => {
    wss.clients.forEach((client) => {
      const sock = client as SocketWithAlive;
      if (sock.isAlive === false) {
        sock.terminate();
        return;
      }
      sock.isAlive = false;
      sock.ping();
    });
  }, HEARTBEAT_INTERVAL_MS);

  const close = () =>
    new Promise<void>((resolve) => {
      clearInterval(sweepTimer);
      clearInterval(heartbeatTimer);
      manager.disposeAll();
      wss.close(() => {
        server.close(() => resolve());
      });
    });

  server.listen(port, host, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`[ngebok-ws] Listening on http://${host}:${actualPort} (ws path: /ws)`);
  });

  return { server, wss, manager, close };
}

// Only start HTTP/WS listener directly when run as CLI entrypoint
if (
  typeof process !== 'undefined' &&
  process.env.NODE_ENV !== 'test' &&
  !process.env.VITEST
) {
  const instance = startNgebokServer();
  const shutdown = () => {
    instance.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
