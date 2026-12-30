import { dropOpeningWaiter, isOpening, openingReady } from './roundGate';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { PlayerId } from '@engine/types/game';
import { validateGameRules } from '@engine/config/game';
import { validateScoringRules } from '@engine/config/scoring';
import { validateChickenRules } from '@engine/config/chicken';
import { GameRoom, type GameRoomOptions, type RoomConnection } from '@server/GameRoom';
import { RoomManager } from '@server/RoomManager';
import { loadOnlineServerConfig, type OnlineServerConfig } from '@server/config';
import {
  ONLINE_PROTOCOL_VERSION,
  SUPPORTED_CLIENT_COMMANDS,
  isClientCommandEnvelope,
  sanitizeNickname,
  type AddBotPayload,
  type ClientCommandEnvelope,
  type CreateRoomPayload,
  type SetGameRulesPayload,
  type ErrorPayload,
  type JoinRoomPayload,
  type RemoveBotPayload,
  type ResumeRoomPayload,
  type ServerMessageEnvelope,
  type SetReadyPayload,
  type SetSeatStrategyPayload,
  type SubmitActionPayload,
} from '@server/protocol';
import {
  closeRoom,
  departSeat,
  continueRoomSeries,
  endRoomSeries,
  getRoomMetaState,
  installRoomExtensions,
  normalizeInitialCoins,
  normalizeRoundLimit,
  setRoomInitialCoins,
  setRoomRoundLimit,
  setRoomSeatVoice,
} from './roomExtensions';
import { defaultSeatVoices, isVoicePackId } from '../core/voicePacks';

installRoomExtensions();

interface BoundRoom {
  room: GameRoom;
  playerId: PlayerId;
}

interface LiveConnection extends RoomConnection {
  socket: WebSocket;
  unboundSeq: number;
  bound: BoundRoom | null;
  rateWindowStartedAt: number;
  rateWindowMessages: number;
  alive: boolean;
}

export interface OnlineServerHandle {
  readonly config: OnlineServerConfig;
  listen(): Promise<{ host: string; port: number; path: string }>;
  close(): Promise<void>;
}

const EXTENDED_COMMANDS = [
  ...SUPPORTED_CLIENT_COMMANDS,
  'set_initial_coins',
  'set_round_limit',
  'continue_series',
  'end_series',
  'set_seat_voice',
  'opening_ready',
] as const;

function seatRetentionMs(status: ReturnType<GameRoom['getStatus']>) {
  return (status === 'waiting' ? 5 : status === 'settled' ? 10 : 15) * 60_000;
}

export function expireSeats(offline: Map<GameRoom, Map<PlayerId, number>>, now: number) {
  for (const [room, deadlines] of offline) {
    for (const [player, deadline] of deadlines) {
      if (deadline > now) continue;
      deadlines.delete(player);
      departSeat(room, player);
    }
    if (!deadlines.size) offline.delete(room);
  }
}

export function createOnlineServer(
  overrides: Partial<OnlineServerConfig> = {},
  roomRules: Pick<GameRoomOptions, 'scoringRules' | 'chickenRules'> = {},
): OnlineServerHandle {
  const config = { ...loadOnlineServerConfig(), ...overrides };
  const rooms = new RoomManager({
    ...roomRules,
    decisionTimeoutMs: config.decisionTimeoutMs,
    disconnectGraceMs: config.disconnectGraceMs,
  });
  const liveConnections = new Set<LiveConnection>();
  const offline = new Map<GameRoom, Map<PlayerId, number>>();
  const owners = new Map<string, LiveConnection>();
  let stopping = false;

  function bind(connection: LiveConnection, room: GameRoom, playerId: PlayerId) {
    const key = room.roomId + ':' + playerId;
    const previous = owners.get(key);
    if (previous && previous !== connection) {
      previous.bound = null;
      sendError(previous, { code: 'SESSION_REPLACED', message: '此座位已在其他页面恢复' });
      previous.socket.close(4001, 'Session replaced');
    }
    owners.set(key, connection);
    connection.bound = { room, playerId };
    const deadlines = offline.get(room);
    deadlines?.delete(playerId);
    if (!deadlines?.size) offline.delete(room);
  }

  function unbind(connection: LiveConnection, leave: boolean) {
    if (!connection.bound) return;
    const { room, playerId } = connection.bound;
    connection.bound = null;
    if (room.getConnectionPlayer(connection.id) !== playerId) return;
    owners.delete(room.roomId + ':' + playerId);
    if (stopping) return;
    if (leave) {
      departSeat(room, playerId);
      if (room.getStatus() === 'closed') rooms.deleteClosedRooms();
      return;
    }
    room.disconnect(connection.id);
    dropOpeningWaiter(room, playerId);
    const deadlines = offline.get(room) ?? new Map<PlayerId, number>();
    deadlines.set(playerId, Date.now() + seatRetentionMs(room.getStatus()));
    offline.set(room, deadlines);
  }

  const httpServer = createServer((request, response) =>
    handleHttp(request, response, config.path),
  );
  const webSocketServer = new WebSocketServer({
    server: httpServer,
    path: config.path,
    maxPayload: config.maxPayloadBytes,
    verifyClient: ({ origin }: { origin: string }) =>
      config.allowedOrigins.length === 0 ||
      Boolean(origin && config.allowedOrigins.includes(origin)),
  });

  webSocketServer.on('connection', (socket) => {
    const connection: LiveConnection = {
      id: randomBytes(18).toString('base64url'),
      socket,
      unboundSeq: 0,
      bound: null,
      rateWindowStartedAt: Date.now(),
      rateWindowMessages: 0,
      alive: true,
      send(message) {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      },
    };

    liveConnections.add(connection);
    socket.on('pong', () => {
      connection.alive = true;
    });
    socket.on('message', (data: RawData) => handleMessage(connection, data));
    socket.on('close', () => {
      liveConnections.delete(connection);
      unbind(connection, false);
    });
    socket.on('error', (error: Error) => console.error(`[联机服务] WebSocket 错误: ${error.message}`));
  });

  const heartbeat = setInterval(() => {
    expireSeats(offline, Date.now());
    rooms.deleteClosedRooms();
    for (const connection of liveConnections) {
      if (!connection.alive) {
        connection.socket.terminate();
        continue;
      }
      connection.alive = false;
      connection.socket.ping();
    }
  }, 30_000);
  heartbeat.unref();

  function handleMessage(connection: LiveConnection, raw: RawData): void {
    if (!allowMessage(connection)) {
      sendError(connection, { code: 'RATE_LIMITED', message: '消息发送过于频繁' });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.toString());
    } catch {
      sendError(connection, { code: 'INVALID_JSON', message: '消息不是合法 JSON' });
      return;
    }
    if (!isClientCommandEnvelope(parsed)) {
      sendError(connection, { code: 'INVALID_MESSAGE', message: '消息信封不符合联机协议' });
      return;
    }
    try {
      dispatchCommand(connection, parsed);
    } catch (error) {
      sendError(connection, {
        commandId: parsed.commandId,
        code: parsed.type === 'resume_room' ? 'RESUME_REJECTED' : 'COMMAND_REJECTED',
        message: error instanceof Error ? error.message : '命令执行失败',
      });
    }
  }

  function dispatchCommand(connection: LiveConnection, command: ClientCommandEnvelope): void {
    if (command.type === 'create_room') {
      assertUnbound(connection);
      const payload = command.payload as CreateRoomPayload & {
        initialCoins?: unknown;
        roundLimit?: unknown;
        voicePack?: unknown;
      };
      const room = rooms.createRoom(connection, sanitizeNickname(payload?.nickname), {
        ...(payload?.rules !== undefined && { gameRules: validateGameRules(payload.rules) }),
        ...(payload?.scoringRules !== undefined && { scoringRules: validateScoringRules(payload.scoringRules) }),
        ...(payload?.chickenRules !== undefined && { chickenRules: validateChickenRules(payload.chickenRules) }),
      });
      const meta = getRoomMetaState(room);
      if (payload?.initialCoins !== undefined) {
        const init = normalizeInitialCoins(payload.initialCoins);
        meta.initialCoins = init;
        meta.balances = { 0: init, 1: init, 2: init, 3: init };
      }
      if (payload?.roundLimit !== undefined) {
        meta.roundLimit = normalizeRoundLimit(payload.roundLimit);
      }
      if (isVoicePackId(payload?.voicePack)) {
        meta.seatVoices = defaultSeatVoices(0, payload.voicePack);
      }
      bind(connection, room, 0);
      room.announceHostBinding();
      return;
    }
    if (command.type === 'join_room') {
      assertUnbound(connection);
      const payload = command.payload as JoinRoomPayload & { voicePack?: unknown };
      const room = rooms.getByCode(payload?.roomCode || '');
      if (!room) throw new Error('房间不存在');
      const binding = room.join(connection, sanitizeNickname(payload?.nickname));
      bind(connection, room, binding.selfPlayerId);
      if (isVoicePackId(payload?.voicePack)) {
        setRoomSeatVoice(room, binding.selfPlayerId, payload.voicePack);
      }
      return;
    }
    if (command.type === 'resume_room') {
      assertUnbound(connection);
      const payload = command.payload as ResumeRoomPayload;
      const room = rooms.getByCode(payload?.roomCode || '');
      if (!room) throw new Error('房间不存在');
      const binding = room.resume(connection, payload?.resumeToken || '');
      bind(connection, room, binding.selfPlayerId);
      return;
    }

    const { room, playerId } = requireBound(connection, command.roomId);
    const commandType = command.type as string;
    switch (commandType) {
      case 'set_ready':
        room.setReady(playerId, Boolean((command.payload as SetReadyPayload)?.ready));
        break;
      case 'add_bot':
        room.addBot(playerId, (command.payload as AddBotPayload)?.strategy);
        break;
      case 'remove_bot':
        room.removeBot(playerId, (command.payload as RemoveBotPayload)?.playerId);
        break;
      case 'set_seat_strategy': {
        const payload = command.payload as SetSeatStrategyPayload;
        room.setSeatStrategy(playerId, payload?.playerId, payload?.strategy);
        break;
      }
      case 'start_game':
        room.startGame(playerId);
        break;
      case 'set_game_rules': {
        const payload = command.payload as SetGameRulesPayload;
        room.setGameRules(playerId, payload?.rules, payload?.scoringRules, payload?.chickenRules);
        break;
      }
      case 'set_ai_interval':
        room.setAIInterval(playerId, (command.payload as { ms?: unknown })?.ms);
        break;
      case 'set_trusteeship':
        room.setTrusteeship(playerId, (command.payload as { enabled?: unknown })?.enabled);
        break;
      case 'set_exchange_rules':
        room.setExchangeRules(playerId, (command.payload as { rules?: unknown })?.rules);
        break;
      case 'set_initial_coins':
        setRoomInitialCoins(room, playerId, (command.payload as { initialCoins?: unknown })?.initialCoins);
        break;
      case 'set_round_limit':
        setRoomRoundLimit(room, playerId, (command.payload as { roundLimit?: unknown })?.roundLimit);
        break;
      case 'continue_series':
        continueRoomSeries(room, playerId, (command.payload as { roundLimit?: unknown })?.roundLimit);
        break;
      case 'end_series':
        endRoomSeries(room, playerId);
        break;
      case 'set_seat_voice':
        setRoomSeatVoice(room, playerId, (command.payload as { voicePack?: unknown })?.voicePack);
        break;
      case 'opening_ready':
        openingReady(room, playerId, (command.payload as { roundId?: unknown })?.roundId);
        break;
      case 'submit_action':
        if (isOpening(room)) throw new Error('开局动画尚未完成');
        room.submitAction(playerId, command.commandId, command.payload as SubmitActionPayload);
        break;
      case 'request_sync':
        room.requestSync(playerId);
        break;
      case 'leave_room':
        unbind(connection, true);
        break;
      case 'ping':
        room.sendPong(playerId, { echo: command.payload });
        break;
      default:
        throw new Error(`不支持的命令 ${command.type}`);
    }
  }

  function requireBound(connection: LiveConnection, roomId?: string): BoundRoom {
    if (!connection.bound) throw new Error('连接尚未加入房间');
    const { room, playerId } = connection.bound;
    if (room.getConnectionPlayer(connection.id) !== playerId) throw new Error('当前连接已失效');
    if (roomId && roomId !== connection.bound.room.roomId) {
      throw new Error('roomId 与当前连接不匹配');
    }
    return connection.bound;
  }

  function assertUnbound(connection: LiveConnection): void {
    if (connection.bound) throw new Error('连接已经加入房间');
  }

  function allowMessage(connection: LiveConnection): boolean {
    const now = Date.now();
    if (now - connection.rateWindowStartedAt >= 10_000) {
      connection.rateWindowStartedAt = now;
      connection.rateWindowMessages = 0;
    }
    connection.rateWindowMessages += 1;
    return connection.rateWindowMessages <= 100;
  }

  function sendError(connection: LiveConnection, payload: ErrorPayload): void {
    if (connection.bound) {
      connection.bound.room.sendError(connection.bound.playerId, payload);
      return;
    }
    connection.unboundSeq += 1;
    const message: ServerMessageEnvelope<ErrorPayload> = {
      protocolVersion: ONLINE_PROTOCOL_VERSION,
      type: 'error',
      serverSeq: connection.unboundSeq,
      timestamp: Date.now(),
      payload,
    };
    connection.send(message);
  }

  return {
    config,
    listen: () =>
      new Promise((resolve, reject) => {
        const onError = (error: Error) => reject(error);
        httpServer.once('error', onError);
        httpServer.listen(config.port, config.host, () => {
          httpServer.off('error', onError);
          const address = httpServer.address();
          const port = typeof address === 'object' && address ? address.port : config.port;
          resolve({ host: config.host, port, path: config.path });
        });
      }),
    close: () =>
      new Promise((resolve) => {
        stopping = true;
        clearInterval(heartbeat);
        for (const room of offline.keys()) closeRoom(room);
        for (const connection of owners.values()) {
          if (connection.bound) closeRoom(connection.bound.room);
        }
        offline.clear();
        owners.clear();
        for (const connection of liveConnections) connection.socket.terminate();
        webSocketServer.close(() => httpServer.close(() => resolve()));
      }),
  };
}

function handleHttp(
  request: IncomingMessage,
  response: ServerResponse,
  webSocketPath: string,
): void {
  const pathname = request.url?.split('?', 1)[0];
  if (request.method === 'GET' && (pathname === '/health' || pathname === webSocketPath)) {
    response.statusCode = 200;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.end(
      JSON.stringify({
        ok: true,
        service: 'rzmajiang-online',
        protocolVersion: ONLINE_PROTOCOL_VERSION,
        buildCommit: process.env.MAHJONG_BUILD_COMMIT || 'unknown',
        pid: process.pid,
        supportedCommands: EXTENDED_COMMANDS,
      }),
    );
    return;
  }
  response.statusCode = 404;
  response.end('Not found');
}

async function startFromCommandLine(): Promise<void> {
  const server = createOnlineServer();
  const address = await server.listen();
  console.log(
    `Mahjong online server listening on http://${address.host}:${address.port}${address.path}`,
  );
  const shutdown = () => {
    void server.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const entryPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (entryPath === import.meta.url) {
  void startFromCommandLine().catch((error) => {
    console.error(
      `[联机服务] 启动失败: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
}
