import { seaBottomActive } from '@engine/config/game';
import { cardsToCountMap, cardKey, cardName, type Card } from '@engine/types/card';
import type { BaoTingAction, DiscardAction } from '@engine/types/action';
import type { PlayerId } from '@engine/types/game';
import type { ChickenRules } from '@engine/config/chicken';
import type { ScoringRules } from '@engine/config/scoring';
import { publicTileDanger } from '@agent/algorithm/guizhou-v3';
import type { PlayerView, UIState } from '@rz-client/state/gameReducer';
import type { BaoTingDecision } from '@rz-client/state/interaction';
import type { AIHintState } from '@rz-client/agent/agentHint';
import {
  getCurrentTingHint,
  getDiscardTingHints,
  tingDiscardRecords,
  type TingHint,
} from '@rz-client/components/tingHints';
import { rankDiscardTingCandidates } from '@rz-client/components/discardTingValue';
import {
  buildChickenHighlightRules,
  chickenTileStatus,
  type ChickenHighlightRules,
  type ChickenTileZone,
} from '@rz-client/components/chickenHighlightState';
import {
  chickenHighlightMode,
  shouldShowSettlement,
  type ChickenHighlightMode,
} from '@rz-client/components/settlementVisibility';
import { recommendedDiscardIndex } from '@rz-client/components/playerHandRecommendation';
import { tableSeatIndex } from '@rz-client/components/TableSeats';
import type { FullJiSeat, TableSide } from './types';

export interface InteractionDerived {
  selfPlayer: PlayerView;
  baoTingActions: BaoTingAction[];
  hasBaoTingOffer: boolean;
  hasHuBeforeBaoTing: boolean;
  baoTingDecision: BaoTingDecision;
  forcedWin: boolean;
  seaActive: boolean;
  handInteractionMode: 'normal' | 'locked' | 'bao_ting';
  canDiscard: boolean;
  turnPrompt: string | undefined;
  canDebugSwap: boolean;
  legalDiscards: DiscardAction[];
  recommendedHandIndex: number | null;
}

export interface TingAnalysisDerived {
  visibleCards: Card[];
  discardTingHints: Map<string, TingHint>;
  bestKey: string | null;
  currentTingHint: TingHint | null;
  hoveredTingHint: TingHint | undefined;
}

export interface SettlementVisualDerived {
  hasSettlement: boolean;
  settlementReady: boolean;
  chickenHighlightRules: ChickenHighlightRules | null;
  highlightMode: ChickenHighlightMode;
  fullJiSeats: FullJiSeat[];
  unluckyJiSides: TableSide[];
  revealedChickens: Card[];
}

/** 将玩家逻辑 ID 映射为 3D 牌桌四向方位（自动适配四人 / 三丁拐三人 / 二丁拐两人） */
export function resolveTableSide(
  activeIds: readonly PlayerId[],
  selfPlayerId: PlayerId,
  targetPlayerId: PlayerId,
): TableSide {
  return tableSeatIndex(activeIds, selfPlayerId, targetPlayerId) as TableSide;
}

/** 计算明杠来源玩家相对于当前副露玩家的指向（左家 / 对家 / 右家） */
export function resolveRelativeKongSource(
  ownerSide: TableSide,
  sourceSide: TableSide,
): 'left' | 'across' | 'right' | null {
  if (ownerSide === sourceSide) return null;
  const diff = (sourceSide - ownerSide + 4) % 4;
  if (diff === 1) return 'right';
  if (diff === 2) return 'across';
  if (diff === 3) return 'left';
  return null;
}

export function computeInteractionDerived(
  state: UIState,
  trusteeshipEnabled: boolean,
  baoTingChoice: { promptRevision: number; value: BaoTingDecision },
  aiHint: AIHintState,
  isOnline = false,
): InteractionDerived {
  const selfPlayer = state.players.find((p) => p.id === state.selfPlayerId) ?? state.players[0];

  const baoTingActions = state.availableActions.filter(
    (action): action is BaoTingAction => action.type === 'bao_ting',
  );
  const hasBaoTingOffer =
    state.waitingForHuman && state.promptMode === 'discard' && baoTingActions.length > 0;
  const hasHuBeforeBaoTing =
    hasBaoTingOffer && state.availableActions.some((action) => action.type === 'hu');

  const baoTingDecision: BaoTingDecision =
    baoTingChoice.promptRevision === state.promptRevision
      ? baoTingChoice.value
      : hasHuBeforeBaoTing
      ? 'hu_offered'
      : 'offered';

  const robOffer = state.availableActions.find(
    (a) => a.type === 'hu' && 'robbingKong' in a && Boolean((a as { robbingKong?: boolean }).robbingKong),
  );
  const forcedWin =
    state.availableActions.length === 1 && state.availableActions[0].type === 'hu';
  const seaActive =
    state.phase === 'playing' && seaBottomActive(state.gameRules, state.wallRemaining);

  const handInteractionMode: 'normal' | 'locked' | 'bao_ting' = forcedWin
    ? 'locked'
    : hasBaoTingOffer
    ? baoTingDecision === 'selecting'
      ? 'bao_ting'
      : baoTingDecision === 'offered' || baoTingDecision === 'hu_offered'
      ? 'locked'
      : 'normal'
    : 'normal';

  const canDiscard =
    !forcedWin &&
    !trusteeshipEnabled &&
    !state.exchange &&
    !state.exchangeAnimation &&
    state.waitingForHuman &&
    state.promptMode === 'discard' &&
    (!hasBaoTingOffer || baoTingDecision === 'declined');

  const robCard = robOffer && 'card' in robOffer ? (robOffer as { card: Card }).card : null;
  const turnPrompt =
    state.waitingForHuman && !state.exchange && !state.exchangeAnimation && !trusteeshipEnabled
      ? robCard
        ? `抢杠胡 · ${cardName(robCard)}${forcedWin ? ' · 海底必胡' : ''}`
        : forcedWin
        ? '海底必胡，请选择胡'
        : state.promptMode === 'response'
        ? '轮到你响应'
        : canDiscard
        ? '轮到你出牌'
        : hasBaoTingOffer
        ? baoTingDecision === 'hu_offered'
          ? '请选择胡或过'
          : baoTingActions.some(action => action.shiSanLan)
          ? baoTingDecision === 'selecting'
            ? '任选一张打出，随机定听'
            : '十三烂 · 随机定听'
          : baoTingDecision === 'selecting'
          ? '请选择发光手牌完成报听'
          : '请选择报听或过'
        : undefined
      : undefined;

  const canDebugSwap =
    !isOnline &&
    !forcedWin &&
    !trusteeshipEnabled &&
    state.phase === 'playing' &&
    state.waitingForHuman &&
    state.promptMode === 'discard' &&
    !state.exchange &&
    !state.exchangeAnimation &&
    !state.settlement;

  const legalDiscards = state.availableActions.filter(
    (action): action is DiscardAction => action.type === 'discard',
  );

  const recommendedAction =
    handInteractionMode === 'normal' &&
    (aiHint.action?.type === 'discard' || aiHint.action?.type === 'bao_ting')
      ? aiHint.action
      : null;
  const recommendedHandIndex = selfPlayer?.hand
    ? recommendedDiscardIndex(selfPlayer.hand, state.lastDrawnIndex, recommendedAction)
    : null;

  return {
    selfPlayer,
    baoTingActions,
    hasBaoTingOffer,
    hasHuBeforeBaoTing,
    baoTingDecision,
    forcedWin,
    seaActive,
    handInteractionMode,
    canDiscard,
    turnPrompt,
    canDebugSwap,
    legalDiscards,
    recommendedHandIndex,
  };
}

export function computeTingAnalysis(
  state: UIState,
  interaction: InteractionDerived,
  scoringRules: ScoringRules,
  chickenRules: ChickenRules,
  hoveredHandCard: Card | null,
): TingAnalysisDerived {
  const { selfPlayer, canDiscard, handInteractionMode } = interaction;
  const selfMeldCount =
    Math.floor(selfPlayer.pengCards.length / 3) + selfPlayer.gangEntries.length;

  const visibleCards: Card[] = [
    ...(selfPlayer.hand ?? []),
    ...state.players.flatMap((player) => [
      ...player.discards,
      ...player.pengCards,
      ...player.gangEntries.flatMap((entry) => entry.cards),
    ]),
  ];

  const records = state.publicDiscardRecords ?? tingDiscardRecords(state.logEntries);
  const scoreContext = {
    playerId: state.selfPlayerId,
    pengCards: selfPlayer.pengCards,
    gangEntries: selfPlayer.gangEntries,
    discardRecords: records,
    discardHistory: records
      .filter((record) => record.playerId === state.selfPlayerId)
      .map((record) => record.card),
    gameRules: state.gameRules,
    scoringRules,
    chickenRules,
    isBaoTing: selfPlayer.isBaoTing,
    shiSanLanWait: selfPlayer.shiSanLanWait,
  };

  const canShowDiscardTingHints = canDiscard || handInteractionMode === 'bao_ting';
  const discardTingHints =
    canShowDiscardTingHints && selfPlayer.hand
      ? getDiscardTingHints(selfPlayer.hand, selfMeldCount, visibleCards, {
          ...scoreContext,
          previewBaoTing: handInteractionMode === 'bao_ting',
        })
      : new Map<string, TingHint>();

  let bestKey: string | null = null;
  if (canDiscard && discardTingHints.size > 0) {
    const visible = cardsToCountMap(visibleCards);
    const opponents = state.players
      .filter((p) => p.id !== state.selfPlayerId)
      .map((p) => ({
        isBaoTing: Boolean(p.isBaoTing),
        meldCount: p.pengCards.length / 3 + p.gangEntries.length,
        discards:
          state.publicDiscardRecords
            ?.filter((r) => r.playerId === p.id)
            .map((r) => r.card) ?? p.discards,
      }));
    const legalKeys = new Set(
      state.availableActions.flatMap((a) => (a.type === 'discard' ? [cardKey(a.card)] : [])),
    );
    const candidates = new Map(
      [...discardTingHints].filter(([key]) => legalKeys.has(key)),
    );
    if (candidates.size > 0) {
      bestKey = rankDiscardTingCandidates(candidates, (card) =>
        publicTileDanger(visible, opponents, state.wallRemaining, card),
      ).bestKey;
    }
  }

  const currentTingHint =
    state.phase === 'playing' && selfPlayer.hand
      ? getCurrentTingHint(
          selfPlayer.hand,
          selfMeldCount,
          visibleCards,
          state.lastDrawnIndex,
          scoreContext,
        )
      : null;

  const hoveredTingHint =
    hoveredHandCard && handInteractionMode !== 'locked'
      ? discardTingHints.get(cardKey(hoveredHandCard))
      : undefined;

  return {
    visibleCards,
    discardTingHints,
    bestKey,
    currentTingHint,
    hoveredTingHint,
  };
}

// 只读结算快照。revealedJi 已剔除被碰、杠或胡走的弃牌，不能再叠加牌河。
function fullJiSeats(state: UIState, rules: ChickenHighlightRules): FullJiSeat[] {
  const seats: FullJiSeat[] = [];
  const activeIds = state.players.map((player) => player.id);
  for (const id of activeIds) {
    const snapshot = state.settlement?.playerCards?.[id];
    if (!snapshot) continue;
    const counts = new Map<string, number>();
    const cards: Card[] = [];
    function count(card: Card, zone: ChickenTileZone) {
      const status = chickenTileStatus(rules, id, zone, card);
      if (!status || status === 'reverse') return;
      const key = cardKey(card);
      const total = (counts.get(key) ?? 0) + 1;
      counts.set(key, total);
      if (total === 4) cards.push(card);
    }
    for (const card of snapshot.hand) count(card, 'hand');
    for (const card of snapshot.pengArea) count(card, 'meld');
    for (const gang of snapshot.gangArea) for (const card of gang.cards) count(card, 'meld');
    for (const { card } of snapshot.revealedJi) count(card, 'revealed');
    if (cards.length) seats.push({ side: resolveTableSide(activeIds, state.selfPlayerId, id), cards });
  }
  return seats;
}

// 按结算听牌状态判断，不以是否报听代替。多个碰杠同时命中也只演一次。
function unluckyJiSides(state: UIState, rules: ChickenHighlightRules): TableSide[] {
  const ids = state.players.map((p) => p.id);
  const matches = (card: Card) => rules.fanKeys.has(cardKey(card));
  const sides: TableSide[] = [];
  for (const player of state.players) {
    if (rules.tingStatus[player.id] !== false) continue;
    const cards = state.settlement?.playerCards?.[player.id];
    const peng = cards?.pengArea ?? player.pengCards;
    const gang = cards?.gangArea ?? player.gangEntries;
    if (peng.some(matches) || gang.some((entry) => entry.cards.some(matches))) {
      sides.push(resolveTableSide(ids, state.selfPlayerId, player.id));
    }
  }
  return sides;
}

export function computeSettlementVisuals(state: UIState): SettlementVisualDerived {
  const hasSettlement = Boolean(state.settlement);
  const settlementReady = shouldShowSettlement(hasSettlement, true, state.gameEffects);

  let chickenHighlightRules: ChickenHighlightRules | null = null;
  const result = state.settlement;
  const fanCards = result?.fanPaiJiCards ?? (result?.fanPaiJi ? [result.fanPaiJi] : []);
  if (result) {
    if (result.huPlayer !== null && (result.flippedCard || fanCards.length > 0 || (result.changJiCards?.length ?? 0) > 0)) {
      chickenHighlightRules = buildChickenHighlightRules(result, state.specialChicken);
    }
  }

  const highlightMode = state.settlement
    ? chickenHighlightMode(Boolean(chickenHighlightRules), state.gameEffects)
    : null;

  const catchRules = highlightMode === 'animated' && chickenHighlightRules?.enabled
    ? chickenHighlightRules : null;
  // 翻鸡与捉鸡使用同一份结果，常鸡仍参与全桌计数和高亮。
  const revealedChickens = chickenHighlightRules?.enabled
    ? fanCards.filter((card) => {
        const key = cardKey(card);
        return !chickenHighlightRules.changKeys.has(key) || chickenHighlightRules.goldKeys.has(key);
      })
    : [];
  return {
    hasSettlement,
    settlementReady,
    chickenHighlightRules,
    highlightMode,
    fullJiSeats: catchRules ? fullJiSeats(state, catchRules) : [],
    unluckyJiSides: catchRules ? unluckyJiSides(state, catchRules) : [],
    revealedChickens,
  };
}
