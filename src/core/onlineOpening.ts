import type { Card } from '@engine/types/card';
import type { PlayerId } from '@engine/types/game';
import type { UIState } from '@rz-client/state/gameReducer';

export interface OnlineRound {
  id: string;
  dealer: PlayerId;
  points: number;
  // 只有开局期间才发送批次，其他座位只有数量。
  steps?: { playerId: PlayerId; count: number; cards?: Card[] }[];
}

/** 在私有快照上逐批显示手牌，不修改服务器快照，也不伪造对手的牌。 */
export function dealingView(state: UIState, round: OnlineRound, completed: number): UIState {
  if (!round.steps) return state;
  const steps = round.steps.slice(0, completed);
  return {
    ...state,
    phase: 'dealing',
    exchange: null,
    waitingForHuman: false,
    availableActions: [],
    decisionId: null,
    lastDrawnIndex: null,
    currentPlayer: steps.at(-1)?.playerId ?? round.dealer,
    wallRemaining: state.wallRemaining + round.steps.slice(completed).reduce((n, s) => n + s.count, 0),
    players: state.players.map(player => {
      const batches = steps.filter(step => step.playerId === player.id);
      return {
        ...player,
        handCount: batches.reduce((n, s) => n + s.count, 0),
        hand: player.id === state.selfPlayerId ? batches.flatMap(s => s.cards ?? []) : null,
      };
    }),
  };
}
