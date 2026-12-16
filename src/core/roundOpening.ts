import { createSeededRandom } from '@engine/core/table';
import type { PlayerId, SettlementResult } from '@engine/types/game';
import type { TableSide } from './types';

/** 上局没有可用的庄家信息时，把随机定庄留给引擎。 */
export function resolveNextDealerFromSettlement(
  result: SettlementResult | null,
  activeIds: readonly PlayerId[],
): PlayerId | undefined {
  if (result?.dealer === undefined || !activeIds.includes(result.dealer)) return undefined;
  const next = result.paymentType === 'liuju'
    ? result.dealer
    : result.paymentType === 'dianpao' && (result.huPlayers?.length ?? 0) > 1
    ? result.dianPaoPlayer
    : result.huPlayer ?? result.huPlayers?.[0];
  return next !== undefined && activeIds.includes(next) ? next : undefined;
}

export interface WallCut {
  points: number;
  side: TableSide;
  relative: '上家' | '对家' | '下家';
}

/** 只用独立随机序列生成展示点数，断线恢复时也能重建相同的墙头和墙尾。 */
export function rollPoints(seed: number): number {
  return 1 + Math.floor(createSeededRandom(seed ^ 0x7b41c53d)() * 6);
}

export function wallCut(dealer: TableSide, points: number): WallCut {
  const offset = points === 4 ? 1 : points % 2 === 0 ? 3 : 2;
  return {
    points,
    side: ((dealer + offset) % 4) as TableSide,
    relative: offset === 1 ? '下家' : offset === 2 ? '对家' : '上家',
  };
}

interface WallStack {
  side: TableSide;
  slotIndex: number;
  groupTotal: number;
}

/** 按墙尾到墙头排列，每边按该边玩家的视角从左到右编号。 */
export function wallStacks(total: number, cut?: WallCut): WallStack[] {
  const stacks: WallStack[] = [];
  const pairs = total / 2;
  let split = 0;
  for (const side of [0, 1, 2, 3] as const) {
    const groupTotal = Math.floor(pairs / 4) + Number([0, 2, 1, 3][side] < pairs % 4);
    for (let slotIndex = 0; slotIndex < groupTotal; slotIndex++) {
      stacks.push({ side, slotIndex, groupTotal });
    }
    // 从选中墙的右端留出点数对应的整墩，紧邻切口的保留墩是杠后补牌处。
    if (side === cut?.side) split = stacks.length - cut.points;
  }
  return split ? [...stacks.slice(split), ...stacks.slice(0, split)] : stacks;
}
