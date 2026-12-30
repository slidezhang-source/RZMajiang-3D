import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { TileIdentityTracker } = await vite.ssrLoadModule('/src/core/tileMapper.ts');
const { computeSettlementVisuals } = await vite.ssrLoadModule('/src/core/selectors.ts');
const { createInitialState } = await vite.ssrLoadModule('@rz-client/state/gameReducer');

const chicken = { suit: 'tiao', rank: 1 };
const other = { suit: 'tong', rank: 8 };
const ordinary = { suit: 'wan', rank: 2 };

function round() {
  const state = createInitialState(0);
  state.phase = 'playing';
  state.gameEffects = [{ kind: 'catch_ji' }];
  state.settlement = {
    huPlayer: 0, paymentType: 'zimo', specialHu: [], winningCard: ordinary,
    changJiCards: [chicken, other], fanPaiJiCards: [ordinary],
    tingStatus: [true, true, true, true],
    playerCards: state.players.map(() => ({ hand: [], pengArea: [], gangArea: [], revealedJi: [] })),
  };
  return state;
}

function highlights(state, player, zone) {
  const visuals = computeSettlementVisuals(state);
  return new TileIdentityTracker().buildDescriptors({
    state, interaction: {}, ting: {}, exchangeSelectedIndices: [],
    chickenRules: visuals.chickenHighlightRules,
    showChickenHighlights: Boolean(visuals.highlightMode),
  }).filter(d => d.playerId === player && d.zone === zone)
    .sort((a, b) => a.slotIndex - b.slotIndex || a.subIndex - b.subIndex)
    .map(d => d.highlight);
}

test('无联机事件也能逐张还原冲锋和跟冲，重复牌只标一次，快照优先于事件', () => {
  const state = round();
  state.players[1].discards = [chicken, { suit: 'wan', rank: 9 }, chicken, other];
  state.players[2].discards = [chicken];
  state.settlement.playerCards[1].revealedJi = [
    { card: chicken, isChongFengJi: true }, { card: chicken, isChongFengJi: false },
    { card: other, isChongFengJi: false },
  ];
  state.settlement.playerCards[2].revealedJi = [{ card: chicken, isChongFengJi: true }];
  assert.deepEqual(highlights(state, 2, 'river'), ['chicken_chong']);
  state.specialChicken = { kind: 'chong_feng_ji', playerId: 1, zone: 'revealed', card: other };
  assert.deepEqual(highlights(state, 1, 'river'), ['chicken_chong', 'none', 'chicken_chang', 'chicken_chang']);
  state.gameEffects.unshift({ kind: 'fan_ji' });
  assert.deepEqual(highlights(state, 2, 'river'), ['none']);
  state.gameEffects = [];
  assert.deepEqual(highlights(state, 2, 'river'), ['chicken_chong']);
});

test('缺少快照时冲锋事件仅标记首张同名弃牌', () => {
  const state = round();
  delete state.settlement.playerCards;
  state.players[1].discards = [chicken, chicken];
  state.specialChicken = { kind: 'chong_feng_ji', playerId: 1, zone: 'revealed', card: chicken };
  assert.deepEqual(highlights(state, 1, 'river'), ['chicken_chong', 'chicken_chang']);
});

test('责任鸡只标碰入的第三张、明杠顶牌，补杠保留原碰牌位置', () => {
  const state = round();
  const green = 'chicken_chang', red = 'chicken_ze';
  state.specialChicken = { kind: 'responsibility_ji', playerId: 1, zone: 'meld', card: chicken };
  const seat = state.players[1];
  seat.pengCards = Array(3).fill(chicken);
  assert.deepEqual(highlights(state, 1, 'meld_peng'), [green, green, red]);
  seat.pengCards = [];
  seat.gangEntries = [{ type: 'bu', cards: Array(4).fill(chicken) }];
  assert.deepEqual(highlights(state, 1, 'meld_gang'), [green, green, red]);
  assert.deepEqual(highlights(state, 1, 'meld_gang_top'), [green]);
  seat.gangEntries[0].type = 'ming';
  assert.deepEqual(highlights(state, 1, 'meld_gang'), [green, green, green]);
  assert.deepEqual(highlights(state, 1, 'meld_gang_top'), [red]);
  state.settlement.fanPaiJiCards = [chicken];
  assert.deepEqual(highlights(state, 1, 'meld_gang_top'), ['chicken_gold']);
  state.settlement.tingStatus[1] = false;
  assert.deepEqual(highlights(state, 1, 'meld_gang_top'), ['chicken_reverse']);
});

test('点炮胡仅最右胡牌张为责任鸡', () => {
  const state = round();
  state.specialChicken = { kind: 'responsibility_ji', playerId: 0, zone: 'hand', card: chicken };
  Object.assign(state.settlement, { paymentType: 'dianpao', dianPaoPlayer: 2, winningCard: chicken });
  state.settlement.playerCards[0].hand = [chicken, chicken];
  assert.deepEqual(highlights(state, 0, 'hand'), ['chicken_chang', 'chicken_ze']);
});

test('跟冲覆盖事件后，按首出认领记录和补差恢复责任鸡，后续碰牌不误标', () => {
  const state = round();
  state.specialChicken = { kind: 'chong_feng_ji', playerId: 3, zone: 'revealed', card: chicken };
  state.players[1].pengCards = [...Array(3).fill(chicken), ...Array(3).fill(other)];
  state.logEntries = [
    { action: 'discard', player: 2, card: chicken }, { action: 'peng', player: 1, card: chicken },
    { action: 'discard', player: 3, card: other }, { action: 'draw', player: 0 },
    { action: 'discard', player: 2, card: other }, { action: 'peng', player: 1, card: other },
  ];
  const green = 'chicken_chang';
  assert.deepEqual(highlights(state, 1, 'meld_peng'), Array(6).fill(green));
  state.settlement.responsibilityJi = { 1: { 2: 2 } };
  assert.deepEqual(highlights(state, 1, 'meld_peng'), [green, green, 'chicken_ze', green, green, green]);
});

test('抢杠胡和杠上炮的烧鸡玩家不播放倒霉鸡，其他未听玩家仍播放', () => {
  const state = round();
  for (const id of [1, 2]) {
    state.settlement.tingStatus[id] = false;
    state.settlement.playerCards[id].pengArea = Array(3).fill(ordinary);
  }
  for (const hu of ['qiang_gang', 'gang_shang_pao']) {
    Object.assign(state.settlement, { paymentType: 'dianpao', dianPaoPlayer: 1, specialHu: [hu] });
    assert.deepEqual(computeSettlementVisuals(state).unluckyJiSides, [2]);
  }
});
