import type { PlayerId, SettlementResult } from '@engine/types/game';
import { GameRoom } from '@server/GameRoom';
import type { RoomSeatView, RoomStateView } from '@server/protocol';

export const DEFAULT_ROOM_INITIAL_COINS = 200;

export interface RoomCoinsState {
  initialCoins: number;
  balances: Record<PlayerId, number>;
}

export interface ExtendedRoomSeatView extends RoomSeatView {
  coins: number;
}

export interface ExtendedRoomStateView extends RoomStateView {
  initialCoins: number;
  seatCoins: Record<PlayerId, number>;
  seats: Array<ExtendedRoomSeatView | null>;
}

type InternalSeat = {
  playerId: PlayerId;
  ready: boolean;
  control: 'human' | 'bot' | 'disconnect_fallback';
};

interface InternalGameRoom {
  status: 'waiting' | 'playing' | 'settled' | 'closed';
  seats: Array<InternalSeat | null>;
  hostPlayerId: PlayerId;
  roomRevision: number;
  game: unknown;
  ledger: { version: number; games: unknown[] };
  startGame: (playerId: PlayerId) => void;
  setReady: (playerId: PlayerId, ready: boolean) => void;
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

const roomCoinsMap = new WeakMap<GameRoom, RoomCoinsState>();
let extensionsInstalled = false;

export function normalizeInitialCoins(raw: unknown, fallback = DEFAULT_ROOM_INITIAL_COINS): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(999999, Math.floor(n)));
}

export function getRoomCoinsState(room: GameRoom): RoomCoinsState {
  let state = roomCoinsMap.get(room);
  if (!state) {
    state = {
      initialCoins: DEFAULT_ROOM_INITIAL_COINS,
      balances: {
        0: DEFAULT_ROOM_INITIAL_COINS,
        1: DEFAULT_ROOM_INITIAL_COINS,
        2: DEFAULT_ROOM_INITIAL_COINS,
        3: DEFAULT_ROOM_INITIAL_COINS,
      },
    };
    roomCoinsMap.set(room, state);
  }
  return state;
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
  const state = getRoomCoinsState(room);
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

function areAllSeatsReadyForNextRound(internal: InternalGameRoom): boolean {
  if (internal.seats.some((seat) => seat === null)) return false;
  return internal.seats.every(
    (seat) => Boolean(seat) && (seat!.control !== 'human' || seat!.ready),
  );
}

/**
 * 为上游 GameRoom 挂载两项房间级能力（幂等，只注入一次）：
 * 1. 房间内持久化初始金币与每局结算累计余额，随 RoomStateView 下发；
 * 2. 对局结束后留在 settled 态支持牌桌原地准备/取消准备，全员就绪即自动开启下一局。
 */
export function installRoomExtensions(): void {
  if (extensionsInstalled) return;
  extensionsInstalled = true;

  const proto = GameRoom.prototype as unknown as InternalGameRoom;
  const origSendGameEvent = proto.sendGameEvent;
  const origRoomStateFor = proto.roomStateFor;
  const origSetReady = proto.setReady;

  proto.sendGameEvent = function (
    this: GameRoom,
    playerId,
    event,
    gameRevision,
  ) {
    const internal = this as unknown as InternalGameRoom;
    const settledNow = event.type === 'settlement' && internal.status !== 'settled';
    const result = settledNow ? event.result : undefined;

    origSendGameEvent.call(internal, playerId, event, gameRevision);

    if (settledNow && result) {
      const coins = getRoomCoinsState(this);
      for (const seat of internal.seats) {
        if (!seat) continue;
        coins.balances[seat.playerId] =
          (coins.balances[seat.playerId] ?? coins.initialCoins) + (result.totals[seat.playerId] ?? 0);
        // 结算后将人类玩家恢复为未准备态，机器人默认就绪，方便牌桌原地逐个点击准备下一局
        seat.ready = seat.control !== 'human';
      }
    }
  };

  proto.roomStateFor = function (this: GameRoom, selfPlayerId: PlayerId): ExtendedRoomStateView {
    const internal = this as unknown as InternalGameRoom;
    const base = origRoomStateFor.call(internal, selfPlayerId);
    const coins = getRoomCoinsState(this);
    return {
      ...base,
      initialCoins: coins.initialCoins,
      seatCoins: { ...coins.balances },
      seats: base.seats.map((seat) =>
        seat
          ? {
              ...seat,
              coins: coins.balances[seat.playerId] ?? coins.initialCoins,
            }
          : null,
      ),
    };
  };

  proto.setReady = function (this: GameRoom, playerId: PlayerId, ready: boolean): void {
    const internal = this as unknown as InternalGameRoom;
    const seat = internal.requireSeat(playerId);

    if (internal.status === 'settled') {
      seat.ready = Boolean(ready);
      internal.roomRevision += 1;

      if (areAllSeatsReadyForNextRound(internal)) {
        internal.status = 'waiting';
        internal.game = null;
        internal.startGame(internal.hostPlayerId);
        return;
      }

      internal.broadcastRoomState();
      return;
    }

    origSetReady.call(internal, playerId, ready);

    if (
      internal.status === 'waiting' &&
      internal.ledger.games.length > 0 &&
      areAllSeatsReadyForNextRound(internal)
    ) {
      internal.startGame(internal.hostPlayerId);
    }
  };
}
