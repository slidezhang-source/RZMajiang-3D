import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

// 复用项目的 TypeScript、引擎别名和 JSON5 加载方式，无需启动 HTTP 服务。
const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { TileIdentityTracker } = await vite.ssrLoadModule('/src/core/tileMapper.ts');
const { createInitialState, gameReducer } = await vite.ssrLoadModule('@rz-client/state/gameReducer');

const wan = rank => ({ suit: 'wan', rank });
const hand = tiles => tiles.filter(d => d.zone === 'hand' && d.side === 0);
const ids = tiles => tiles.map(d => d.uid);

function table(ranks, drawn = false) {
  const tracker = new TileIdentityTracker();
  const player = 2;
  let state = createInitialState(player);
  state.phase = 'playing';
  state.wallRemaining = 40;
  for (const seat of state.players) seat.handCount = 13;
  state.players[player].hand = ranks.map(wan);
  state.players[player].handCount = ranks.length;
  if (drawn) state.lastDrawnIndex = ranks.length - 1;

  function render(action) {
    if (action) state = gameReducer(state, { player, ...action });
    const tiles = tracker.buildDescriptors({
      state,
      interaction: { legalDiscards: [], baoTingActions: [] },
      ting: { discardTingHints: new Map() },
      exchangeSelectedIndices: [],
    });
    assert.equal(new Set(ids(tiles)).size, tiles.length);
    return tiles;
  }
  return { tracker, render };
}

test('碰后无单独摸牌，出牌补位时对子、刻子保持原来的左右顺序', () => {
  const { render } = table([1, 2, 2, 3, 3, 3, 4, 5, 6, 7, 8, 9, 9]);
  render({ type: 'DISCARD', player: 1, card: wan(9) });
  const before = hand(render({ type: 'PENG', card: wan(9) }));
  const after = render({ type: 'DISCARD', card: wan(1) });
  assert.deepEqual(ids(hand(after)), ids(before.slice(1)));
  assert.equal(after.find(d => d.zone === 'pending_discard').uid, before[0].uid);
});

test('摸入同名牌后打出其他牌，旧牌依次补位，摸牌排在同名牌最右侧', () => {
  const { render } = table([1, 2, 2, 3, 3, 3, 4, 5, 6, 7, 8, 9, 9]);
  const before = hand(render());
  const drawn = hand(render({ type: 'DRAW', card: wan(2) })).at(-1);
  const after = render({ type: 'DISCARD', card: wan(8) });
  const kept = before.filter(d => d.card.rank !== 8);
  kept.splice(3, 0, drawn);
  assert.deepEqual(ids(hand(after)), ids(kept));
  assert.deepEqual(ids(render()), ids(after));
});

test('点击同名牌的任意一张，经过刷新后仍由该实体飞入牌河', () => {
  for (const slot of [1, 2, 3, 13]) {
    const { tracker, render } = table([1, 2, 2, 2, 3, 4, 4, 5, 6, 6, 7, 8, 9, 2], true);
    const before = hand(render());
    tracker.noteDiscard(slot, wan(2));
    render();
    const after = render({ type: 'DISCARD', card: wan(2) });
    assert.equal(after.find(d => d.zone === 'pending_discard').uid, before[slot].uid);
    const kept = before.filter(d => d.slotIndex !== slot).sort((a, b) => a.card.rank - b.card.rank);
    assert.deepEqual(ids(hand(after)), ids(kept));
    const river = render({ type: 'DRAW', player: 3, card: wan(5) });
    assert.equal(river.find(d => d.zone === 'river').uid, before[slot].uid);
  }
});

test('没有点击信息的自动摸切优先打出新摸牌', () => {
  const { render } = table([1, 2, 2, 3, 3, 3, 4, 5, 6, 7, 8, 9, 9, 2], true);
  const before = hand(render());
  const after = render({ type: 'DISCARD', card: wan(2) });
  assert.deepEqual(ids(hand(after)), ids(before.slice(0, -1)));
  assert.equal(after.find(d => d.zone === 'pending_discard').uid, before.at(-1).uid);
});

test('联机快照直接落河时，旧弃牌和剩余同名牌不会替换点中的牌', () => {
  const ranks = [1, 2, 2, 3, 3, 4, 5, 6, 6, 7, 8, 9, 9];
  const { tracker, render } = table(ranks);
  function snapshot(drawn) {
    const discards = drawn ? [wan(2)] : [wan(2), wan(2)];
    const seat = { pengArea: [], gangArea: [], discardHistory: [] };
    return {
      type: 'ONLINE_SYNC',
      view: {
        selfPlayerId: 2,
        self: { ...seat, id: 2, hand: (drawn ? [...ranks, 2] : ranks).map(wan), discardHistory: discards },
        opponents: [0, 1, 3].map(id => ({ ...seat, id, handCount: 13 })),
        discardPool: discards,
        lastDrawn: drawn ? { playerId: 2, card: wan(2) } : null,
        wallRemaining: 35,
      },
    };
  }
  const before = render(snapshot(true));
  tracker.noteDiscard(1, wan(2));
  const after = render(snapshot(false));
  const river = tiles => tiles.filter(d => d.zone === 'river');
  assert.deepEqual(ids(river(after)), [river(before)[0].uid, hand(before)[1].uid]);
  assert.deepEqual(ids(hand(after).slice(1, 3)), [hand(before)[2].uid, hand(before).at(-1).uid]);
});
