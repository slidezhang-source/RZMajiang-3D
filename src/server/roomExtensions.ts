import { beginRound, cancelOpening, dropOpeningWaiter, installRoundGate } from './roundGate';
import type { GameStartEvent } from '@engine/types/event';
import { resolveNextDealerFromSettlement } from '../core/roundOpening';
import {
  defaultSeatVoices,
  isVoicePackId,
  pickUnusedVoicePack,
  type SeatVoicesMap,
  type VoicePackId,
} from '../core/voicePacks';
import type { PlayerId, SettlementResult } from '@engine/types/game';
import { GameRoom } from '@server/GameRoom';
import { GameSession } from '@server/GameSession';
import type { RoomSeatView, RoomStateView } from '@server/protocol';

export { resolveNextDealerFromSettlement };

export const DEFAULT_ROOM_INITIAL_COINS = 200;
export const DEFAULT_ROOM_ROUND_LIMIT = 8;

export interface RoomMetaState {
  initialCoins: number;
  balances: Record<PlayerId, number>;
  seatVoices: SeatVoicesMap;
  roundLimit: number;
  roundsPlayedInSeries: number;
  nextDealer?: PlayerId;
}

export interface ExtendedRoomSeatView extends RoomSeatView {
  coins: number;
  voicePack: VoicePackId;
}

export interface ExtendedRoomStateView extends RoomStateView {
  initialCoins: number;
  seatCoins: Record<PlayerId, number>;
  seatVoices: SeatVoicesMap;
  roundLimit: number;
  roundsPlayedInSeries: number;
  seriesFinished: boolean;
  seats: Array<ExtendedRoomSeatView | null>;
}

type InternalSeat = {
  connection: { id: string } | null;
  resumeToken: string;
  temporaryBot?: boolean;
  playerId: PlayerId;
  ready: boolean;
  control: 'human' | 'bot' | 'disconnect_fallback';
};

interface InternalGameRoom {
  status: 'waiting' | 'playing' | 'settled' | 'closed';
  seats: Array<InternalSeat | null>;
  hostPlayerId: PlayerId;
  roomRevision: number;
  game: GameSession | null;
  decisionTimers: Map<PlayerId, ReturnType<typeof setTimeout>>;
  offerDecision: (snapshot: import('@engine/types/snapshot').DecisionSnapshot, revision: number) => void;
  ledger: { version: number; games: unknown[] };
  startGame: (playerId: PlayerId) => void;
  setReady: (playerId: PlayerId, ready: boolean) => void;
  addBot: (playerId: PlayerId, strategy?: unknown) => void;
  broadcastRoomState: () => void;
  sendRoomState: (playerId: PlayerId) => void;
  requireSeat: (playerId: PlayerId) => InternalSeat;
  roomStateFor: (selfPlayerId: PlayerId) => RoomStateView;
  sendGameEvent: (
    playerId: PlayerId,
    event: { type: string; result?: SettlementResult; seed?: number },
    gameRevision: number,
  ) => void;
}

interface InternalGameSession {
  started: boolean;
  seed: number | null;
  settlement: SettlementResult | null;
  engine: {
    on(type: 'game:start', listener: (event: GameStartEvent) => void): void;
    start: (options?: { humanSeat?: number; seed?: number; dealer?: PlayerId }) => void;
  };
  runTransition: (operation: () => boolean) => void;
  start: (seed: number) => void;
}

const roomMetaMap = new WeakMap<GameRoom, RoomMetaState>();
let extensionsInstalled = false;
// 上游 startGame 同步构造并启动 GameSession，启动期间将房间与新会话关联。
let startingRoom: GameRoom | undefined;

export function normalizeInitialCoins(raw: unknown, fallback = DEFAULT_ROOM_INITIAL_COINS): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(999999, Math.floor(n)));
}

export function normalizeRoundLimit(raw: unknown, fallback = DEFAULT_ROOM_ROUND_LIMIT): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(999, Math.floor(n)));
}

export function getRoomMetaState(room: GameRoom): RoomMetaState {
  let state = roomMetaMap.get(room);
  if (!state) {
    state = {
      initialCoins: DEFAULT_ROOM_INITIAL_COINS,
      balances: {
        0: DEFAULT_ROOM_INITIAL_COINS,
        1: DEFAULT_ROOM_INITIAL_COINS,
        2: DEFAULT_ROOM_INITIAL_COINS,
        3: DEFAULT_ROOM_INITIAL_COINS,
      },
      seatVoices: defaultSeatVoices(0),
      roundLimit: DEFAULT_ROOM_ROUND_LIMIT,
      roundsPlayedInSeries: 0,
      nextDealer: undefined,
    };
    roomMetaMap.set(room, state);
  }
  return state;
}

export function setRoomSeatVoice(
  room: GameRoom,
  playerId: PlayerId,
  rawVoice: unknown,
): void {
  const internal = room as unknown as InternalGameRoom;
  internal.requireSeat(playerId);
  if (!isVoicePackId(rawVoice)) {
    throw new Error('不支持的语音类型');
  }
  const state = getRoomMetaState(room);
  state.seatVoices[playerId] = rawVoice;
  internal.roomRevision += 1;
  internal.broadcastRoomState();
}

export function setRoomInitialCoins(room: GameRoom, playerId: PlayerId, rawAmount: unknown): void {
  const internal = room as unknown as InternalGameRoom;
  if (playerId !== internal.hostPlayerId) {
    throw new Error('只有房主可以修改房间初始金币');
  }
  if (internal.status !== 'waiting' || internal.ledger.games.length > 0) {
    throw new Error('首局开始后不能修改初始金币');
  }
  const normalized = normalizeInitialCoins(rawAmount);
  const state = getRoomMetaState(room);
  state.initialCoins = normalized;
  state.balances = {
    0: normalized,
    1: normalized,
    2: normalized,
    3: normalized,
  };
  internal.roomRevision += 1;
  internal.broadcastRoomState();
}

export function setRoomRoundLimit(room: GameRoom, playerId: PlayerId, rawLimit: unknown): void {
  const internal = room as unknown as InternalGameRoom;
  if (playerId !== internal.hostPlayerId) {
    throw new Error('只有房主可以修改对局次数');
  }
  if (internal.status !== 'waiting' || internal.ledger.games.length > 0) {
    throw new Error('首局开始后不能修改对局次数');
  }
  const state = getRoomMetaState(room);
  state.roundLimit = normalizeRoundLimit(rawLimit);
  for (const seat of internal.seats) {
    if (seat?.control === 'human') seat.ready = false;
  }
  internal.roomRevision += 1;
  internal.broadcastRoomState();
}

export function continueRoomSeries(room: GameRoom, playerId: PlayerId, rawLimit: unknown): void {
  const internal = room as unknown as InternalGameRoom;
  if (playerId !== internal.hostPlayerId) {
    throw new Error('只有房主可以继续游戏');
  }
  const state = getRoomMetaState(room);
  if (internal.status !== 'settled' || state.roundsPlayedInSeries < state.roundLimit) {
    throw new Error('当前未到本场结束汇总阶段');
  }
  state.roundLimit = normalizeRoundLimit(rawLimit);
  state.roundsPlayedInSeries = 0;

  for (const seat of internal.seats) {
    if (!seat) continue;
    seat.ready = seat.control !== 'human' || seat.playerId === internal.hostPlayerId;
  }
  internal.roomRevision += 1;

  if (startIfReady(internal)) return;

  internal.broadcastRoomState();
}

// 对局期间保留玩家编号和账本，临时人机只接管到返回大厅为止。
export function departSeat(room: GameRoom, playerId: PlayerId) {
  const internal = room as unknown as InternalGameRoom;
  const seat = internal.seats[playerId];
  if (!seat || seat.control === 'bot' || internal.status === 'closed') return;
  seat.connection = null;
  seat.resumeToken = '';
  seat.control = 'bot';
  seat.temporaryBot = true;
  seat.ready = true;
  if (internal.status === 'waiting') internal.seats[playerId] = null;
  if (internal.hostPlayerId === playerId) {
    const next = internal.seats.find(s => s?.connection) ??
      internal.seats.find(s => s?.control === 'disconnect_fallback');
    if (!next) {
      closeRoom(room);
      return;
    }
    internal.hostPlayerId = next.playerId;
  }
  internal.roomRevision++;
  if (internal.status === 'settled' && internal.seats.some(s => s?.connection)) {
    const meta = getRoomMetaState(room);
    if (meta.roundsPlayedInSeries < meta.roundLimit && startIfReady(internal)) return;
  }
  internal.broadcastRoomState();
  const pending = internal.game?.getPendingDecision(playerId);
  if (pending && internal.game) internal.offerDecision(pending, internal.game.getGameRevision());
  dropOpeningWaiter(room, playerId);
}

export function closeRoom(room: GameRoom) {
  const internal = room as unknown as InternalGameRoom;
  cancelOpening(room);
  for (const timer of internal.decisionTimers.values()) clearTimeout(timer);
  internal.decisionTimers.clear();
  internal.game = null;
  internal.status = 'closed';
}

export function endRoomSeries(room: GameRoom, playerId: PlayerId): void {
  const internal = room as unknown as InternalGameRoom;
  if (playerId !== internal.hostPlayerId) {
    throw new Error('只有房主可以结束对局');
  }
  const state = getRoomMetaState(room);
  if (internal.status !== 'settled' || state.roundsPlayedInSeries < state.roundLimit) {
    throw new Error('当前未到本场结束汇总阶段');
  }
  internal.status = 'waiting';
  internal.game = null;
  state.roundsPlayedInSeries = 0;
  state.nextDealer = undefined;
  state.balances = {
    0: state.initialCoins,
    1: state.initialCoins,
    2: state.initialCoins,
    3: state.initialCoins,
  };
  internal.ledger.games.length = 0;
  for (const seat of internal.seats) {
    if (!seat) continue;
    if (seat.temporaryBot) internal.seats[seat.playerId] = null;
    else seat.ready = seat.control === 'bot';
  }
  internal.roomRevision += 1;
  internal.broadcastRoomState();
}

function startIfReady(internal: InternalGameRoom) {
  if (!areAllSeatsReadyForNextRound(internal)) return false;
  // 结算后才断线的席位仍可能是未准备态，统一与上游开局校验对齐。
  for (const seat of internal.seats) {
    if (seat?.control === 'disconnect_fallback') seat.ready = true;
  }
  internal.status = 'waiting';
  internal.game = null;
  internal.startGame(internal.hostPlayerId);
  return true;
}

function areAllSeatsReadyForNextRound(internal: InternalGameRoom): boolean {
  if (internal.seats.some((seat) => seat === null)) return false;
  return internal.seats.every(
    (seat) => Boolean(seat) && (seat!.control !== 'human' || seat!.ready),
  );
}

/**
 * 为上游 GameRoom / GameSession 挂载房间级扩展能力（幂等）：
 * 1. 房间初始金币与每局累计金币随 RoomStateView 持久化同步；
 * 2. 局间保持 settled 原地准备，全员就绪自动开局；
 * 3. 支持房主设定对局次数、达限后在汇总面板续局（重选局数）或结束；
 * 4. 不改引擎实现「胡牌者/流局延续/一炮多响放炮者/首局随机」庄家轮转。
 */
export function installRoomExtensions(): void {
  if (extensionsInstalled) return;
  extensionsInstalled = true;

  const sessionProto = GameSession.prototype as unknown as InternalGameSession;
  sessionProto.start = function (this: GameSession, seed: number) {
    const internal = this as unknown as InternalGameSession;
    if (internal.started) throw new Error('牌局已经开始');
    internal.started = true;
    internal.seed = seed >>> 0;
    internal.settlement = null;
    const room = startingRoom;
    const next = room && getRoomMetaState(room).nextDealer;
    const dealer = room && next !== undefined && (room as unknown as InternalGameRoom).seats[next] ? next : undefined;
    if (room) internal.engine.on('game:start', event => beginRound(room, this, event));
    internal.runTransition(() => {
      internal.engine.start({
        humanSeat: 1,
        seed: internal.seed!,
        ...(dealer !== undefined ? { dealer } : {}),
      });
      return true;
    });
  };

  const proto = GameRoom.prototype as unknown as InternalGameRoom;
  installRoundGate(proto);
  const origStartGame = proto.startGame;
  const origSendGameEvent = proto.sendGameEvent;
  const origRoomStateFor = proto.roomStateFor;
  const origSetReady = proto.setReady;
  const origAddBot = proto.addBot;

  proto.addBot = function (this: GameRoom, playerId: PlayerId, strategy?: unknown) {
    const internal = this as unknown as InternalGameRoom;
    const beforeOccupied = new Set(
      internal.seats.filter((s): s is InternalSeat => Boolean(s)).map((s) => s.playerId),
    );
    origAddBot.call(internal, playerId, strategy);
    const added = internal.seats.find(
      (s): s is InternalSeat => s !== null && !beforeOccupied.has(s.playerId),
    );
    if (added) {
      const meta = getRoomMetaState(this);
      const usedVoices = Array.from(beforeOccupied).map((id) => meta.seatVoices[id]);
      if (usedVoices.includes(meta.seatVoices[added.playerId])) {
        meta.seatVoices[added.playerId] = pickUnusedVoicePack(usedVoices, added.playerId);
        internal.roomRevision += 1;
        internal.broadcastRoomState();
      }
    }
  };

  proto.startGame = function (this: GameRoom, playerId: PlayerId) {
    const internal = this as unknown as InternalGameRoom;
    const previous = startingRoom;
    startingRoom = this;
    try {
      origStartGame.call(internal, playerId);
    } finally {
      startingRoom = previous;
    }
  };

  proto.sendGameEvent = function (this: GameRoom, playerId, event, gameRevision) {
    const internal = this as unknown as InternalGameRoom;
    const settledNow = event.type === 'settlement' && internal.status !== 'settled';
    const result = settledNow ? event.result : undefined;

    origSendGameEvent.call(internal, playerId, event, gameRevision);

    if (settledNow && result) {
      const meta = getRoomMetaState(this);
      const activeIds: PlayerId[] = [];
      for (const seat of internal.seats) {
        if (!seat) continue;
        activeIds.push(seat.playerId);
        meta.balances[seat.playerId] =
          (meta.balances[seat.playerId] ?? meta.initialCoins) + (result.totals[seat.playerId] ?? 0);
        // 结算后人类恢复为未准备态，机器人默认就绪
        seat.ready = seat.control !== 'human';
      }
      meta.roundsPlayedInSeries += 1;
      meta.nextDealer = resolveNextDealerFromSettlement(result, activeIds);
    }
  };

  proto.roomStateFor = function (this: GameRoom, selfPlayerId: PlayerId): ExtendedRoomStateView {
    const internal = this as unknown as InternalGameRoom;
    const base = origRoomStateFor.call(internal, selfPlayerId);
    const meta = getRoomMetaState(this);
    const seriesFinished =
      internal.status === 'settled' && meta.roundsPlayedInSeries >= meta.roundLimit;
    return {
      ...base,
      initialCoins: meta.initialCoins,
      seatCoins: { ...meta.balances },
      seatVoices: { ...meta.seatVoices },
      roundLimit: meta.roundLimit,
      roundsPlayedInSeries: meta.roundsPlayedInSeries,
      seriesFinished,
      seats: base.seats.map((seat) =>
        seat
          ? {
              ...seat,
              coins: meta.balances[seat.playerId] ?? meta.initialCoins,
              voicePack: meta.seatVoices[seat.playerId],
            }
          : null,
      ),
    };
  };

  proto.setReady = function (this: GameRoom, playerId: PlayerId, ready: boolean): void {
    const internal = this as unknown as InternalGameRoom;
    const seat = internal.requireSeat(playerId);
    const meta = getRoomMetaState(this);

    if (internal.status === 'settled') {
      if (meta.roundsPlayedInSeries >= meta.roundLimit) {
        throw new Error('本场对局次数已满，请等待房主选择继续游戏或结束对局');
      }
      seat.ready = Boolean(ready);
      internal.roomRevision += 1;

      if (startIfReady(internal)) return;

      internal.broadcastRoomState();
      return;
    }

    origSetReady.call(internal, playerId, ready);

    if (
      internal.status === 'waiting' &&
      internal.ledger.games.length > 0 &&
      meta.roundsPlayedInSeries < meta.roundLimit &&
      areAllSeatsReadyForNextRound(internal)
    ) {
      internal.startGame(internal.hostPlayerId);
    }
  };
}
