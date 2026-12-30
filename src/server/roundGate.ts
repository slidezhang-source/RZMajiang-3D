import { randomUUID } from 'node:crypto';
import type { GameStartEvent } from '@engine/types/event';
import type { PlayerId } from '@engine/types/game';
import type { DecisionSnapshot } from '@engine/types/snapshot';
import type { GameRoom } from '@server/GameRoom';
import type { GameSession } from '@server/GameSession';
import type { PlayerGameView } from '@server/protocol';
import type { OnlineRound } from '../core/onlineOpening';
import { rollPoints } from '../core/roundOpening';

export const OPENING_TIMEOUT_MS = 15_000;

// 与 roomExtensions 使用相同的上游房间接口。所有决策仍由 GameRoom 计时和执行。
interface Room {
  game: GameSession | null;
  seats: Array<{ playerId: PlayerId; control: string; connection: unknown } | null>;
  offerDecision(snapshot: DecisionSnapshot, revision: number): void;
  scheduleFallback(snapshot: DecisionSnapshot, delay: number): void;
  sendState(id: PlayerId, view: PlayerGameView & { round?: OnlineRound }): void;
}
interface Round {
  info: OnlineRound;
  gate?: {
    waiting: Set<PlayerId>;
    steps: GameStartEvent['dealSteps'];
    timer: ReturnType<typeof setTimeout>;
  };
}
const rounds = new WeakMap<GameSession, Round>();

function current(room: Room) {
  return room.game && rounds.get(room.game);
}

export function beginRound(room: GameRoom, session: GameSession, event: GameStartEvent) {
  const internal = room as unknown as Room;
  const waiting = new Set(internal.seats.flatMap(s =>
    s?.control === 'human' && s.connection ? [s.playerId] : []));
  const round: Round = {
    info: { id: randomUUID(), dealer: event.dealer, points: rollPoints(event.seed) },
  };
  rounds.set(session, round);
  if (!waiting.size) return;
  const timer = setTimeout(() => release(internal, round), OPENING_TIMEOUT_MS);
  timer.unref?.();
  round.gate = { waiting, steps: event.dealSteps, timer };
}

function release(room: Room, round: Round) {
  const game = room.game;
  if (!game || current(room) !== round || !round.gate) return;
  clearTimeout(round.gate.timer);
  round.gate = undefined;
  // 先让所有客户端结束演出，再按当前连接、托管状态启动决策和倒计时。
  for (const seat of room.seats) {
    if (seat?.connection) room.sendState(seat.playerId, game.getPlayerView(seat.playerId));
  }
  for (const seat of room.seats) {
    const pending = seat && game.getPendingDecision(seat.playerId);
    if (pending) room.offerDecision(pending, game.getGameRevision());
  }
}

export function openingReady(room: GameRoom, player: PlayerId, roundId: unknown) {
  const internal = room as unknown as Room;
  const round = current(internal);
  if (!round?.gate || round.info.id !== roundId) return;
  round.gate.waiting.delete(player);
  if (!round.gate.waiting.size) release(internal, round);
}

// 离线席位无需等待动画确认；重连后直接接收当前快照。
export function dropOpeningWaiter(room: GameRoom, player: PlayerId) {
  const round = current(room as unknown as Room);
  if (round?.gate) openingReady(room, player, round.info.id);
}

export function cancelOpening(room: GameRoom) {
  const round = current(room as unknown as Room);
  if (round?.gate) {
    clearTimeout(round.gate.timer);
    round.gate = undefined;
  }
}

export function installRoundGate(proto: object) {
  const room = proto as Room;
  const { offerDecision, scheduleFallback, sendState } = room;
  room.offerDecision = function (snapshot, revision) {
    if (!current(this)?.gate) offerDecision.call(this, snapshot, revision);
  };
  // 上游在断线时直接调度托管，绕过 offerDecision。
  room.scheduleFallback = function (snapshot, delay) {
    if (!current(this)?.gate) scheduleFallback.call(this, snapshot, delay);
  };
  room.sendState = function (player, view) {
    const round = current(this);
    if (!round) return sendState.call(this, player, view);
    const steps = round.gate?.steps.map(({ playerId, cards }) => ({
      playerId, count: cards.length, ...(playerId === player ? { cards } : {}),
    }));
    sendState.call(this, player, {
      ...view,
      pendingDecision: steps ? null : view.pendingDecision,
      round: { ...round.info, steps },
    });
  };
}

export function isOpening(room: GameRoom) {
  return Boolean(current(room as unknown as Room)?.gate);
}
