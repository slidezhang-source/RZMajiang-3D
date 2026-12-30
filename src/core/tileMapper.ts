import { wallStacks, type WallCut } from './roundOpening';
import { cardEq, cardKey, cardSort, type Card } from '@engine/types/card';
import type { PlayerId } from '@engine/types/game';
import type { UIState } from '@rz-client/state/gameReducer';
import {
  chickenDisplayStatus,
  chickenTileStatus,
  type ChickenHighlightRules,
  type ChickenTileZone,
} from '@rz-client/components/chickenHighlightState';
import {
  resolveRelativeKongSource,
  resolveTableSide,
  type InteractionDerived,
  type TingAnalysisDerived,
} from './selectors';
import type {
  PhysicalTileDescriptor,
  TableSide,
  TileHighlightState,
  TileZone,
} from './types';

export const PHYSICAL_POOL_SIZE = 112;

interface LogicalTileDraft extends Omit<PhysicalTileDescriptor, 'uid'> {
  matchSig: string;
}

// 结算只按双方汇总责任鸡补差。用首张常鸡的认领日志定位具体牌，
// 避免后续跟冲或另一种常鸡覆盖上一次的责任事件。
function responsibilityClaims(state: UIState, rules: ChickenHighlightRules) {
  const claims = new Set<string>();
  const special = state.specialChicken;
  if (special?.kind === 'responsibility_ji') {
    claims.add(`${special.playerId}:${special.zone}:${cardKey(special.card)}`);
  }
  const adjustments = state.settlement?.responsibilityJi;
  if (!adjustments) return claims;
  const seen = new Set<string>();
  let pending: { key: string; source: PlayerId } | undefined;
  for (const entry of state.logEntries) {
    if (entry.action === 'draw') pending = undefined;
    if (!entry.card) continue;
    const key = cardKey(entry.card);
    if (entry.action === 'discard') {
      pending = rules.changKeys.has(key) && !seen.has(key) ? { key, source: entry.player } : undefined;
      seen.add(key);
    } else if (pending?.key === key && adjustments[entry.player]?.[pending.source] !== undefined) {
      if (entry.action === 'peng' || entry.action === 'ming_gang') {
        claims.add(`${entry.player}:meld:${key}`);
      } else if (entry.action === 'dian_pao_hu') {
        claims.add(`${entry.player}:hand:${key}`);
      }
    }
  }
  return claims;
}

/**
 * 108 张实体麻将牌持久化身份追踪器：
 * 保证同一张牌从 牌墙 -> 手牌 -> 换牌 -> 待响应焦点 -> 牌河 -> 碰杠区 的跨区迁移始终复用同一个 3D 实体 UID，
 * 使 Three.js 牌池天然呈现真实的抓牌、甩牌、碰牌聚拢、换三张滑行与推牌亮面物理轨迹。
 */
export class TileIdentityTracker {
  private prevByUid = new Map<number, PhysicalTileDescriptor>();
  private selectedDiscardUid?: number;

  /** 引擎按牌面出牌，只有前端知道玩家点中或拖出了哪一张同名牌。 */
  noteDiscard(handIndex: number, card: Card): void {
    this.selectedDiscardUid = [...this.prevByUid.values()].find(
      p => p.zone === 'hand' && p.side === 0 && p.slotIndex === handIndex &&
        p.card && cardEq(p.card, card),
    )?.uid;
  }

  reset(): void {
    this.prevByUid.clear();
    this.selectedDiscardUid = undefined;
  }

  buildDescriptors(params: {
    state: UIState;
    cut?: WallCut;
    interaction: InteractionDerived;
    ting: TingAnalysisDerived;
    chickenRules: ChickenHighlightRules | null;
    showChickenHighlights: boolean;
    hoveredHandCard: Card | null;
    exchangeSelectedIndices: number[];
    debugSwapEnabled: boolean;
  }): PhysicalTileDescriptor[] {
    const {
      state,
      interaction,
      ting,
      chickenRules,
      showChickenHighlights,
      hoveredHandCard,
      exchangeSelectedIndices,
      debugSwapEnabled,
    } = params;

    if (state.phase === 'idle') {
      this.reset();
      return [];
    }

    const activeIds = state.players.map((p) => p.id);
    const drafts: LogicalTileDraft[] = [];
    const authoritativeSettlement =
      state.settlement ?? state.gameEffects.find((e) => e.settlement)?.settlement ?? null;
    const hasSettlement = Boolean(state.settlement);

    // 识别当前已触发胡牌的玩家及其胡牌张（无论是自摸还是放炮胡，均立即扑倒手牌并将胡牌张置于最右侧留出间距）
    const WIN_EFFECT_KINDS = new Set([
      'hu',
      'gang_shang_hua',
      'gang_shang_pao',
      'qiang_gang',
      'sea_draw',
      'sea_discard',
      'big_hand',
    ]);
    const winningCardByPlayer = new Map<PlayerId, Card>();
    if (authoritativeSettlement && authoritativeSettlement.paymentType !== 'liuju') {
      const winners =
        authoritativeSettlement.huPlayers ??
        (authoritativeSettlement.huPlayer !== null ? [authoritativeSettlement.huPlayer] : []);
      for (const wid of winners) {
        const wCard =
          authoritativeSettlement.huDetails?.[wid]?.winningCard ??
          authoritativeSettlement.winningCard;
        if (wCard) winningCardByPlayer.set(wid, wCard);
      }
    }
    for (const eff of state.gameEffects) {
      if (WIN_EFFECT_KINDS.has(eff.kind) && eff.card && !winningCardByPlayer.has(eff.player)) {
        winningCardByPlayer.set(eff.player, eff.card);
      }
    }
    // 一炮多响或胡牌日志已先于 SETTLE 到达时，立即把所有点炮胡/自摸胡牌家及其胡牌张全部纳入扑倒置右集合
    for (const log of state.logEntries) {
      if (
        (log.action === 'dian_pao_hu' || log.action === 'zimo') &&
        log.card &&
        !winningCardByPlayer.has(log.player)
      ) {
        winningCardByPlayer.set(log.player, log.card);
      }
    }

    // 找出每位玩家报听时打出的宣言牌（在牌河中横置展示）
    const baoTingRiverIndexByPlayer = new Map<PlayerId, number>();
    const riverCounter = new Map<PlayerId, number>();
    let pendingBaoTingPlayer: PlayerId | null = null;
    for (const log of state.logEntries) {
      if (log.action === 'bao_ting') {
        pendingBaoTingPlayer = log.player;
      } else if (log.action === 'discard') {
        const idx = riverCounter.get(log.player) ?? 0;
        if (pendingBaoTingPlayer === log.player && !baoTingRiverIndexByPlayer.has(log.player)) {
          baoTingRiverIndexByPlayer.set(log.player, idx);
          pendingBaoTingPlayer = null;
        }
        riverCounter.set(log.player, idx + 1);
      }
    }

    // 找出最新一张未被吃碰的落河弃牌
    let latestDiscardPlayer: PlayerId | null = null;
    if (!state.pendingDiscard) {
      for (let i = state.logEntries.length - 1; i >= 0; i--) {
        const entry = state.logEntries[i];
        if (entry.action === 'peng' || entry.action === 'ming_gang' || entry.action === 'dian_pao_hu') {
          break;
        }
        if (entry.action === 'discard') {
          latestDiscardPlayer = entry.player;
          break;
        }
      }
    }

    const claims = showChickenHighlights && chickenRules ? responsibilityClaims(state, chickenRules) : null;
    const resolveHighlight = (
      card: Card | null,
      playerId: PlayerId,
      chickenZone: ChickenTileZone,
      special = false,
      isRecommended = false,
    ): TileHighlightState => {
      if (!card) return 'none';

      if (showChickenHighlights && chickenRules && chickenZone) {
        const rawStatus = chickenTileStatus(chickenRules, playerId, chickenZone, card);
        const display = chickenDisplayStatus(rawStatus, special);
        if (display === 'gold') return 'chicken_gold';
        if (display === 'special') return chickenZone === 'revealed' ? 'chicken_chong' : 'chicken_ze';
        if (display === 'fan') return 'chicken_fan';
        if (display === 'chang') return 'chicken_chang';
        if (display === 'reverse') return 'chicken_reverse';
      }

      if (isRecommended) return 'recommended';
      if (chickenZone !== 'hand' && hoveredHandCard && cardEq(hoveredHandCard, card)) {
        return 'same_card';
      }
      return 'none';
    };

    // --- 1. 四家手牌、换牌动画扣牌、碰杠副露、牌河 ---
    for (const player of state.players) {
      const side = resolveTableSide(activeIds, state.selfPlayerId, player.id);
      const isSelf = player.id === state.selfPlayerId;
      const isClaim = (zone: 'hand' | 'meld', card: Card) =>
        claims?.has(`${player.id}:${zone}:${cardKey(card)}`) ?? false;

      // 结算或胡牌触发时优先使用权威公开手牌；胡牌者无论自摸还是放炮胡，均将胡的那张牌单独排到最右边
      const playerWinCard = winningCardByPlayer.get(player.id) ?? null;
      const isWinningPlayer = playerWinCard !== null;
      const settledCards =
        authoritativeSettlement?.playerCards?.[player.id]?.hand ?? null;
      const rawHandCards = settledCards ?? player.hand;
      let handCards: Card[] | null = rawHandCards;
      if (isWinningPlayer && playerWinCard && rawHandCards) {
        const ordered = [...rawHandCards];
        if (ordered.length % 3 === 2) {
          let winIdx = -1;
          for (let k = ordered.length - 1; k >= 0; k--) {
            if (cardEq(ordered[k], playerWinCard)) {
              winIdx = k;
              break;
            }
          }
          if (winIdx >= 0) {
            const [picked] = ordered.splice(winIdx, 1);
            handCards = [...cardSort(ordered), picked];
          } else {
            handCards = ordered;
          }
        } else if (ordered.length % 3 === 1) {
          // 放炮胡在权威结算快照到达前的瞬时帧：将吃进的放炮牌直接补在手牌最右边
          handCards = [...cardSort(ordered), { ...playerWinCard }];
        }
      }
      const isHandRevealedFlat = hasSettlement || isWinningPlayer;
      // 杠上炮和抢杠胡先保留源家手牌站姿，让刚体模拟接管翻倒。结算牌面和交互规则不变。
      const waitingForBlast = state.gameEffects.some(
        effect => (effect.kind === 'gang_shang_pao' || effect.kind === 'qiang_gang') && effect.sourcePlayer === player.id,
      );
      const opponentLocked = !isSelf && !isHandRevealedFlat && Boolean(player.isBaoTing);

      // 开局换牌飞出过场中的扣牌
      const exAnim = state.exchangeAnimation;
      const outgoingCount = exAnim ? exAnim.counts[player.id] ?? 0 : 0;

      if (exAnim && isSelf) {
        // 自己换牌过场：保留手牌 + 换入抬升牌 + 桌前飞出扣牌
        const displayHand = [...exAnim.kept, ...exAnim.incoming];
        displayHand.forEach((card, i) => {
          const isIncoming = i >= exAnim.kept.length;
          drafts.push({
            matchSig: `hand-${player.id}-${cardKey(card)}-${i}`,
            visible: true,
            card,
            faceDown: false,
            zone: 'hand',
            side,
            playerId: player.id,
            slotIndex: i,
            subIndex: 0,
            groupTotal: displayHand.length,
            isExchangeIncoming: isIncoming,
            highlight: isIncoming ? 'recommended' : 'none',
          });
        });
        exAnim.outgoing.forEach((card, i) => {
          drafts.push({
            matchSig: `exout-${player.id}-${i}`,
            visible: true,
            card,
            faceDown: true,
            zone: 'exchange_out',
            side,
            playerId: player.id,
            slotIndex: i,
            subIndex: exAnim.direction ?? 0,
            groupTotal: exAnim.outgoing.length,
            highlight: 'none',
          });
        });
      } else {
        const rawCount = Math.max(0, player.handCount - outgoingCount);
        const effectiveHandCount = handCards
          ? handCards.length
          : isWinningPlayer && rawCount % 3 === 1
          ? rawCount + 1
          : rawCount;

        const bestIndex =
          isSelf && handCards
            ? player.isBaoTing
              ? state.lastDrawnIndex ?? -1
              : handCards.findIndex((c) => cardKey(c) === ting.bestKey)
            : -1;

        for (let i = 0; i < effectiveHandCount; i++) {
          const isWinningRightmostTile = isWinningPlayer && i === effectiveHandCount - 1;
          const card = opponentLocked
            ? null
            : handCards?.[i] ?? (isWinningRightmostTile ? playerWinCard : null);
          const hasDrawnGap = isWinningPlayer
            ? isWinningRightmostTile
            : isSelf &&
              !isHandRevealedFlat &&
              !state.exchange &&
              state.lastDrawnIndex !== null &&
              i === state.lastDrawnIndex;

          let interactionMeta: PhysicalTileDescriptor['interaction'];
          let isDimmed = false;
          let hasTingMarker = false;
          let isBestTing = false;
          let isExchangeSelected = false;

          if (isSelf && card && !isHandRevealedFlat) {
            if (state.exchange && state.promptMode === 'exchange') {
              const rules = state.exchange.rules;
              const locked = state.exchange.submitted.includes(player.id) || !state.waitingForHuman;
              const selectedCards = exchangeSelectedIndices
                .map((idx) => handCards?.[idx])
                .filter((c): c is Card => Boolean(c));
              const max =
                rules.mode === 'equal'
                  ? rules.count
                  : Math.min(rules.maxCount, effectiveHandCount);
              const alreadySelected = exchangeSelectedIndices.includes(i);
              const canToggle =
                !locked &&
                (alreadySelected ||
                  (selectedCards.length < max &&
                    (!rules.sameSuit ||
                      selectedCards.length === 0 ||
                      card.suit === selectedCards[0].suit)));
              isExchangeSelected = alreadySelected;
              isDimmed = !canToggle && !alreadySelected;
              interactionMeta = {
                handIndex: i,
                card,
                canPlay: canToggle,
                mode: 'exchange',
              };
            } else if (debugSwapEnabled && interaction.canDebugSwap) {
              interactionMeta = { handIndex: i, card, canPlay: true, mode: 'debug' };
            } else {
              const discardAct = interaction.legalDiscards.find((a) => cardEq(a.card, card));
              const baoTingAct = interaction.baoTingActions.find((a) => cardEq(a.card, card));
              const isBaoTingCandidate =
                interaction.handInteractionMode === 'bao_ting' && Boolean(baoTingAct);
              const isLockedAfterBaoTing =
                Boolean(player.isBaoTing) &&
                interaction.canDiscard &&
                i !== state.lastDrawnIndex;
              const isEnabled =
                interaction.handInteractionMode === 'bao_ting'
                  ? isBaoTingCandidate
                  : interaction.handInteractionMode === 'normal' &&
                    interaction.canDiscard &&
                    !isLockedAfterBaoTing &&
                    Boolean(discardAct);

              isDimmed =
                interaction.handInteractionMode === 'locked' ||
                (interaction.handInteractionMode === 'bao_ting' && !isBaoTingCandidate) ||
                isLockedAfterBaoTing;

              const tingHint = isEnabled ? ting.discardTingHints.get(cardKey(card)) : undefined;
              hasTingMarker = Boolean(tingHint || isBaoTingCandidate);
              isBestTing =
                Boolean(tingHint) &&
                interaction.handInteractionMode === 'normal' &&
                interaction.canDiscard &&
                i === bestIndex &&
                cardKey(card) === ting.bestKey;

              interactionMeta = {
                handIndex: i,
                card,
                canPlay: isEnabled && !debugSwapEnabled,
                mode: interaction.handInteractionMode === 'bao_ting' ? 'bao_ting' : 'discard',
              };
            }
          }

          const isRecommended =
            isSelf &&
            !isHandRevealedFlat &&
            interaction.handInteractionMode === 'normal' &&
            interaction.recommendedHandIndex === i;

          drafts.push({
            matchSig: `hand-${player.id}-${card ? cardKey(card) : 'back'}-${i}`,
            visible: true,
            card,
            faceDown: !card,
            zone: 'hand',
            side,
            playerId: player.id,
            slotIndex: i,
            subIndex: isHandRevealedFlat && !waitingForBlast ? 1 : 0, // subIndex=1 标记胡牌/结算推倒平摊亮面态
            groupTotal: effectiveHandCount,
            hasDrawnGap,
            isBaoTing: Boolean(player.isBaoTing),
            isDimmed,
            hasTingMarker,
            isBestTing,
            isExchangeSelected,
            highlight: resolveHighlight(card, player.id, 'hand',
              isWinningRightmostTile && !!card && isClaim('hand', card), isRecommended),
            interaction: interactionMeta,
          });
        }

        // 对手换牌过场扣牌
        if (exAnim && !isSelf && outgoingCount > 0) {
          for (let i = 0; i < outgoingCount; i++) {
            drafts.push({
              matchSig: `exout-${player.id}-${i}`,
              visible: true,
              card: null,
              faceDown: true,
              zone: 'exchange_out',
              side,
              playerId: player.id,
              slotIndex: i,
              subIndex: exAnim.direction ?? 0,
              groupTotal: outgoingCount,
              highlight: 'none',
            });
          }
        }
      }

      // --- 2. 碰杠副露区 ---
      const pengGroupCount = Math.floor(player.pengCards.length / 3);
      const totalMeldGroups = pengGroupCount + player.gangEntries.length;
      // 引擎分开返回碰组、杠组。按上帧牌值保留物理槽位，补杠不会重新排列旧组。
      const oldSlots=new Map<string,number>();
      for(const old of this.prevByUid.values()){
        if(old.playerId===player.id && old.zone.startsWith('meld_') && old.card)
          oldSlots.set(cardKey(old.card),old.slotIndex);
      }
      const present=[...player.pengCards,...player.gangEntries.flatMap(g=>g.cards)];
      const reserved=new Set(present.map(c=>oldSlots.get(cardKey(c))).filter((n):n is number=>n!==undefined&&n<totalMeldGroups));
      function slot(card:Card){
        const previous=oldSlots.get(cardKey(card));
        if(previous!==undefined&&previous<totalMeldGroups)return previous;
        let next=0;while(reserved.has(next))next++;
        reserved.add(next);return next;
      }

      for (let p = 0; p < player.pengCards.length; p += 3) {
        const triplet = player.pengCards.slice(p, p + 3);
        const meldGroupIdx=slot(triplet[0]);
        triplet.forEach((card, sub) => {
          drafts.push({
            matchSig: `peng-${player.id}-${meldGroupIdx}-${sub}-${cardKey(card)}`,
            visible: true,
            card,
            faceDown: false,
            zone: 'meld_peng',
            side,
            playerId: player.id,
            slotIndex: meldGroupIdx,
            subIndex: sub,
            groupTotal: totalMeldGroups,
            highlight: resolveHighlight(card, player.id, 'meld',
              sub === 2 && isClaim('meld', card)),
          });
        });
      }

      for (const gang of player.gangEntries) {
        const meldGroupIdx=slot(gang.cards[0]);
        const sourceSide =
          gang.fromPlayer !== undefined
            ? resolveTableSide(activeIds, state.selfPlayerId, gang.fromPlayer)
            : null;
        const kongDir =
          sourceSide !== null ? resolveRelativeKongSource(side, sourceSide) : null;

        const baseThree = gang.cards.slice(0, 3);
        baseThree.forEach((card, sub) => {
          const isAnDown = gang.type === 'an';
          drafts.push({
            matchSig: `gang-${player.id}-${meldGroupIdx}-${sub}-${isAnDown ? 'back' : cardKey(card)}`,
            visible: true,
            card: isAnDown ? null : card,
            faceDown: isAnDown,
            zone: 'meld_gang',
            side,
            playerId: player.id,
            slotIndex: meldGroupIdx,
            subIndex: sub,
            groupTotal: totalMeldGroups,
            kongSourceDir: sub === 1 ? kongDir : null,
            highlight: isAnDown ? 'none' : resolveHighlight(card, player.id, 'meld',
              gang.type === 'bu' && sub === 2 && isClaim('meld', card)),
          });
        });

        const topCard = gang.cards[3] ?? gang.cards[0];
        drafts.push({
          matchSig: `gangtop-${player.id}-${meldGroupIdx}-${cardKey(topCard)}`,
          visible: true,
          card: topCard,
          faceDown: false,
          zone: 'meld_gang_top',
          side,
          playerId: player.id,
          slotIndex: meldGroupIdx,
          subIndex: 1,
          groupTotal: totalMeldGroups,
          kongSourceDir: kongDir,
          highlight: resolveHighlight(topCard, player.id, 'meld',
            gang.type === 'ming' && isClaim('meld', topCard)),
        });

      }

      // --- 3. 牌河与待响应焦点牌 ---
      const hasPendingFromThisPlayer =
        state.pendingDiscard?.playerId === player.id &&
        state.pendingDiscard.status === 'waiting' &&
        !hasSettlement;

      // 快照只含未被认领的鸡牌，按同名牌在牌河中的出现次序逐张匹配。
      const charges = new Map<string, boolean[]>();
      if (showChickenHighlights) {
        for (const entry of authoritativeSettlement?.playerCards?.[player.id]?.revealedJi ?? []) {
          const key = cardKey(entry.card);
          const flags = charges.get(key) ?? [];
          flags.push(entry.isChongFengJi);
          charges.set(key, flags);
        }
        const event = state.specialChicken;
        if (event?.kind === 'chong_feng_ji' && event.playerId === player.id && !charges.has(cardKey(event.card))) {
          charges.set(cardKey(event.card), [true]);
        }
      }
      player.discards.forEach((card, dIdx) => {
        const isPendingFocus =
          hasPendingFromThisPlayer && dIdx === player.discards.length - 1;
        const isBaoTingDecl = baoTingRiverIndexByPlayer.get(player.id) === dIdx;
        const isLatest =
          !isPendingFocus &&
          latestDiscardPlayer === player.id &&
          dIdx === player.discards.length - 1 &&
          !hasSettlement;

        drafts.push({
          matchSig: isPendingFocus
            ? `pending-${player.id}-${cardKey(card)}`
            : `river-${player.id}-${dIdx}-${cardKey(card)}`,
          visible: true,
          card,
          faceDown: false,
          zone: isPendingFocus ? 'pending_discard' : 'river',
          side,
          playerId: player.id,
          slotIndex: dIdx,
          subIndex: 0,
          groupTotal: player.discards.length,
          baoTingRiverIndex: baoTingRiverIndexByPlayer.get(player.id),
          isBaoTingDeclaration: isBaoTingDecl,
          isLatestDiscard: isLatest,
          highlight: resolveHighlight(card, player.id, 'revealed', charges.get(cardKey(card))?.shift()),
        });
      });
    }

    // --- 4. 四边双层 3D 牌墙 ---
    const totalDeckSize = (state.gameRules?.allowedSuits.length ?? 3) * 36;
    const wallCount = Math.max(0, Math.min(totalDeckSize, state.wallRemaining));
    const tailDraws = state.wallTailDraws ??
      state.players.reduce((count, p) => count + p.gangEntries.length, 0);
    drafts.push(...this.wallDrafts(totalDeckSize, wallCount, interaction.seaActive, tailDraws, params.cut));
    return this.assignUids(drafts);
  }

  fullWall(count: number): PhysicalTileDescriptor[] {
    return this.assignUids(this.wallDrafts(count, count, false));
  }

  private wallDrafts(total: number, count: number, sea: boolean, tailDraws = 0, cut?: WallCut) {
    const drafts: LogicalTileDraft[] = [];
    const stacks = wallStacks(total, cut);
    // 两端都先摸上层。分别计算每墩还剩几张，避免从尾端补牌后上层悬空。
    const first = Math.min(tailDraws, total - count);
    const end = first + count;
    for (let i = Math.floor(first / 2); i * 2 < end; i++) {
      const stack = stacks[i];
      const height = Math.min(end, i * 2 + 2) - Math.max(first, i * 2);
      for (let layer = 0; layer < height; layer++) {
        drafts.push({
          ...stack,
          matchSig: `wall-${stack.side}-${stack.slotIndex}-${layer}`,
          visible: true,
          card: null,
          faceDown: true,
          zone: 'wall',
          playerId: null,
          subIndex: layer,
          highlight: sea && count - drafts.length <= 4 ? 'recommended' : 'none',
        });
      }
    }
    return drafts;
  }

  private assignUids(drafts: LogicalTileDraft[]): PhysicalTileDescriptor[] {
    const usedUids = new Set<number>();
    const assigned = new Array<PhysicalTileDescriptor | null>(drafts.length).fill(null);

    // 构建上一帧的快速索引
    const prevList = [...this.prevByUid.values()];
    const prevBySig = new Map<string, number>();
    for (const p of prevList) {
      const sig = this.signatureOf(p);
      if (!prevBySig.has(sig)) prevBySig.set(sig, p.uid);
    }

    const bind = (idx: number, old: PhysicalTileDescriptor | undefined) => {
      if (!old) return;
      assigned[idx] = { ...drafts[idx], uid: old.uid };
      usedUids.add(old.uid);
    };

    // 同槽优先会让整体平移的对子交叉换位。先按本家手牌从左到右的顺序匹配，
    // 包括碰后无摸牌间隔的出牌。右侧新摸牌自然排在已有的同名牌之后。
    const hand = prevList.filter(p => p.zone === 'hand' && p.side === 0);
    const nextHand = drafts.filter(d => d.zone === 'hand' && d.side === 0);
    const handChanged =
      hand.length !== nextHand.length || nextHand.some(d => !prevBySig.has(d.matchSig));
    if (handChanged) {
      const selected = hand.find(p => p.uid === this.selectedDiscardUid);
      this.selectedDiscardUid = undefined;
      if (selected?.card) {
        // 只认本家新增的弃牌，兼容联机快照直接落河以及出牌前的悬停刷新。
        const { card, playerId } = selected;
        const isOwnDiscard = (tile: LogicalTileDraft | PhysicalTileDescriptor) =>
          tile.playerId === playerId && (tile.zone === 'pending_discard' || tile.zone === 'river');
        const riverSize = prevList.filter(isOwnDiscard).length;
        const index = drafts.findIndex(
          d => isOwnDiscard(d) && d.slotIndex === riverSize && d.card && cardEq(d.card, card),
        );
        if (index >= 0) bind(index, selected);
      }
      drafts.forEach((d, i) => {
        const { card, playerId } = d;
        if (d.zone !== 'hand' || d.side !== 0 || !card) return;
        const match = hand.find(
          p => p.playerId === playerId && !usedUids.has(p.uid) && p.card && cardEq(p.card, card),
        );
        bind(i, match);
      });
    }

    // Pass 1: 完全同槽位/同签名精确命中（保持静止牌 100% 稳定）
    drafts.forEach((draft, idx) => {
      if (assigned[idx]) return;
      const exactUid = prevBySig.get(draft.matchSig);
      if (exactUid !== undefined && !usedUids.has(exactUid)) {
        usedUids.add(exactUid);
        assigned[idx] = { ...draft, uid: exactUid };
      }
    });

    // 收集上一帧未被复用的空闲旧牌（用于跨区域飞行匹配！）
    const releasedPrev = prevList.filter((p) => !usedUids.has(p.uid));

    // 先保留补杠的三张碰牌，再取外部弃牌，余下张数来自本家手牌。
    drafts.forEach((d,i)=>{
      if(assigned[i]||d.zone!=='meld_gang'||!d.card)return;
      bind(i,releasedPrev.find(p=>!usedUids.has(p.uid)&&p.zone==='meld_peng'&&p.playerId===d.playerId&&p.slotIndex===d.slotIndex&&p.subIndex===d.subIndex&&p.card&&cardEq(p.card,d.card!)));
    });
    drafts.forEach((d,i)=>{
      if(assigned[i]||!d.card||!(d.zone==='meld_peng'&&d.subIndex===2||d.zone==='meld_gang_top'))return;
      bind(i,releasedPrev.find(p=>!usedUids.has(p.uid)&&(p.zone==='pending_discard'||p.zone==='river')&&p.playerId!==d.playerId&&p.card&&cardEq(p.card,d.card!)));
    });
    drafts.forEach((d,i)=>{
      if(assigned[i]||!d.zone.startsWith('meld_'))return;
      bind(i,releasedPrev.find(p=>!usedUids.has(p.uid)&&p.zone==='hand'&&p.playerId===d.playerId&&(!p.card||!d.card||cardEq(p.card,d.card))));
    });

    // Pass 1.5: 同家手牌就地保留（修复结算推倒/亮牌或重排时，各家手牌跨座位/跨牌河乱飞）
    const pickClosestHand = (
      draft: LogicalTileDraft,
      predicate: (p: PhysicalTileDescriptor) => boolean,
    ): PhysicalTileDescriptor | undefined => {
      let best: PhysicalTileDescriptor | undefined;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const p of releasedPrev) {
        if (usedUids.has(p.uid) || p.zone !== 'hand' || p.playerId !== draft.playerId || !predicate(p)) {
          continue;
        }
        const dist = Math.abs(p.slotIndex - draft.slotIndex);
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
        }
      }
      return best;
    };
    drafts.forEach((draft, idx) => {
      if (assigned[idx] || draft.zone !== 'hand' || !draft.card) return;
      bind(idx, pickClosestHand(draft, (p) => p.card !== null && cardEq(p.card, draft.card!)));
    });
    drafts.forEach((draft, idx) => {
      if (assigned[idx] || draft.zone !== 'hand') return;
      bind(idx, pickClosestHand(draft, (p) => p.slotIndex === draft.slotIndex));
    });
    drafts.forEach((draft, idx) => {
      if (assigned[idx] || draft.zone !== 'hand') return;
      bind(idx, pickClosestHand(draft, () => true));
    });

    // Pass 2: 同牌面跨区迁移匹配（如：手牌打出飞入焦点/牌河、焦点牌滑入碰杠区、换三张归位）
    drafts.forEach((draft, idx) => {
      if (assigned[idx] || !draft.card) return;
      const targetKey = cardKey(draft.card);
      const matchIdx = releasedPrev.findIndex(
        (p) =>
          !usedUids.has(p.uid) &&
          p.card !== null &&
          cardKey(p.card) === targetKey &&
          (p.playerId === draft.playerId ||
            p.zone === 'pending_discard' ||
            (draft.zone === 'hand' && draft.subIndex === 1 && draft.hasDrawnGap && p.zone === 'river') ||
            ((draft.zone === 'meld_peng' || draft.zone === 'meld_gang') && p.zone === 'river')),
      );
      if (matchIdx >= 0) {
        const picked = releasedPrev[matchIdx];
        usedUids.add(picked.uid);
        assigned[idx] = { ...draft, uid: picked.uid };
      }
    });

    // Pass 3: 牌墙抓牌 / 发牌飞行匹配（牌墙消失的牌飞入新摸手牌或换牌过场）
    const releasedWall = releasedPrev.filter((p) => !usedUids.has(p.uid) && p.zone === 'wall');
    drafts.forEach((draft, idx) => {
      if (assigned[idx]) return;
      if (
        (draft.zone === 'hand' || draft.zone === 'exchange_out') &&
        releasedWall.length > 0
      ) {
        const picked = releasedWall.pop()!;
        usedUids.add(picked.uid);
        assigned[idx] = { ...draft, uid: picked.uid };
      }
    });

    // Pass 4: 兜底分配剩余池内空闲 UID
    let nextFreeUid = 0;
    const result: PhysicalTileDescriptor[] = [];
    for (let idx = 0; idx < drafts.length; idx++) {
      if (assigned[idx]) {
        result.push(assigned[idx]!);
        continue;
      }
      while (usedUids.has(nextFreeUid) && nextFreeUid < PHYSICAL_POOL_SIZE) {
        nextFreeUid += 1;
      }
      if (nextFreeUid >= PHYSICAL_POOL_SIZE) break;
      usedUids.add(nextFreeUid);
      result.push({ ...drafts[idx], uid: nextFreeUid });
    }

    this.prevByUid.clear();
    for (const item of result) {
      this.prevByUid.set(item.uid, item);
    }

    return result;
  }

  private signatureOf(d: PhysicalTileDescriptor): string {
    const k = d.card ? cardKey(d.card) : 'back';
    if (d.zone === 'wall') return `wall-${d.side}-${d.slotIndex}-${d.subIndex}`;
    if (d.zone === 'hand') return `hand-${d.playerId}-${k}-${d.slotIndex}`;
    if (d.zone === 'exchange_out') return `exout-${d.playerId}-${d.slotIndex}`;
    if (d.zone === 'meld_peng') return `peng-${d.playerId}-${d.slotIndex}-${d.subIndex}-${k}`;
    if (d.zone === 'meld_gang') return `gang-${d.playerId}-${d.slotIndex}-${d.subIndex}-${k}`;
    if (d.zone === 'meld_gang_top') return `gangtop-${d.playerId}-${d.slotIndex}-${k}`;
    if (d.zone === 'pending_discard') return `pending-${d.playerId}-${k}`;
    if (d.zone === 'river') return `river-${d.playerId}-${d.slotIndex}-${k}`;
    if (d.zone === 'fan_ji_flip') return `fanji-${k}`;
    return `${d.zone}-${d.uid}`;
  }
}
