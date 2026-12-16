import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { Vector3 } from 'three';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { resolveNextDealerFromSettlement: dealer, rollPoints, wallCut, wallStacks } =
  await vite.ssrLoadModule('/src/core/roundOpening.ts');
const { faceUp } = await vite.ssrLoadModule('/src/world/OpeningDie.ts');
const { GameEngine } = await vite.ssrLoadModule('@engine/engine');
const { getAvailableActions } = await vite.ssrLoadModule('@engine/core/rules');
const { TileIdentityTracker } = await vite.ssrLoadModule('/src/core/tileMapper.ts');
const { createInitialState, gameReducer } = await vite.ssrLoadModule('@rz-client/state/gameReducer');
const wan = rank => ({ suit: 'wan', rank });

test('一炮多响放炮者坐庄，流局连庄，其他胡牌者坐庄，缺席时随机', () => {
  const ids = [0, 1, 2, 3];
  const multi = { dealer: 1, paymentType: 'dianpao', huPlayers: [2, 3], huPlayer: 2, dianPaoPlayer: 0 };
  assert.equal(dealer(multi, ids), 0);
  assert.equal(dealer({ ...multi, dianPaoPlayer: undefined }, ids), undefined);
  assert.equal(dealer({ dealer: 0, paymentType: 'liuju', huPlayer: null }, ids), 0);
  assert.equal(dealer({ ...multi, huPlayers: [2] }, ids), 2);
  assert.equal(dealer({ dealer: 3, paymentType: 'zimo', huPlayer: 1 }, ids), 1);
  assert.equal(dealer({ ...multi, dealer: undefined }, ids), undefined);
  assert.equal(dealer({ ...multi, huPlayers: [2] }, [0, 1]), undefined);
  assert.equal(dealer(null, ids), undefined);
});

test('引擎在新洗牌和指定牌墙下均从指定庄家起手，首个出牌决策属于庄家', () => {
  const source = new GameEngine();
  let complete;
  source.on('game:start', e => {
    complete = [...source.getContext().table.wall, ...e.dealSteps.flatMap(step => step.cards).reverse()];
  });
  source.start({ seed: 51 });
  assert.equal(complete.length, 108);
  for (const wall of [undefined, complete]) {
    for (const id of [0, 1, 2, 3]) {
      const engine = new GameEngine();
      const events = [];
      engine.on('game:start', e => events.push(e.dealSteps[0].playerId));
      engine.on('action:request', e => events.push(e.snapshot.playerId));
      engine.start({ seed: 218, dealer: id, wall });
      assert.deepEqual(events, [id, id]);
      assert.equal(engine.getPlayer(id).hand.length, 14);
      if (wall) assert.deepEqual(engine.getContext().table.wall, complete.slice(0, -53));
    }
  }
});

test('六面实际朝上点数与开墙一致，四个方向、72/108 张均按墙主右手边留墩', () => {
  const normals = [[0,1,0], [0,0,1], [1,0,0], [-1,0,0], [0,0,-1], [0,-1,0]];
  const pointsSeen = new Set(Array.from({ length: 120 }, (_, seed) => rollPoints(seed)));
  assert.equal(pointsSeen.size, 6);
  for (const n of pointsSeen) {
    assert.ok(new Vector3(...normals[n-1]).applyQuaternion(faceUp(n)).y > 0.99999);
    for (const d of [0, 1, 2, 3]) {
      const cut = wallCut(d, n);
      assert.equal(cut.side, (d + [2,3,2,1,2,3][n-1]) % 4);
      for (const total of [72, 108]) {
        const stacks = wallStacks(total, cut);
        const head = stacks.at(-1);
        assert.equal(head.side, cut.side);
        assert.equal(head.slotIndex, head.groupTotal - n - 1);
        assert.equal(stacks[0].slotIndex, head.slotIndex + 1);
        assert.equal(stacks[n-1].slotIndex, head.groupTotal - 1);
        assert.equal(new Set(stacks.map(p => p.side + '-' + p.slotIndex)).size, total/2);
      }
    }
  }
});

test('开墙抓牌和杠补用原实体，杠成立不提前移墙，补摸从尾墩先上后下取牌', () => {
  const tracker = new TileIdentityTracker();
  const cut = wallCut(0, 4);
  let state = createInitialState(0);
  function draw(action) {
    if (action) state = gameReducer(state, action);
    return tracker.buildDescriptors({
      state, cut, interaction: { legalDiscards: [], baoTingActions: [] },
      ting: { discardTingHints: new Map() }, exchangeSelectedIndices: [],
    });
  }
  const wall = a => a.filter(p => p.zone === 'wall');
  const hand = a => a.filter(p => p.zone === 'hand');
  const ids = a => a.map(p => p.uid);
  const all = draw({ type: 'BEGIN_DEAL', seed: 5, dealer: 0, wallSize: 108 });
  const first = draw({ type: 'DEAL_BATCH', player: 0, cards: [1,1,1,1].map(wan) });
  assert.deepEqual(ids(hand(first)), ids(all.slice(-4).reverse()));
  const cards = [1,1,1,1,2,2,2,2,3,4,5,6,7,8].map(wan);
  let table = draw({ type: 'INIT_GAME', dealer: 0, hands: {0:cards,1:[],2:[],3:[]}, wallRemaining:55 });
  for (const rank of [1, 2]) {
    const before = wall(table);
    const gang = draw({ type:'GANG', gangType:'an', player: 0, card: wan(rank) });
    assert.deepEqual(ids(wall(gang)), ids(before));
    table = draw({ type:'DRAW', player:0, card:wan(9) });
    const tail = all[2-rank];
    assert.equal(hand(table).at(-1).uid, tail.uid);
    assert.deepEqual(ids(wall(table)), ids(before.filter(p=>p.uid!==tail.uid)));
    assert.deepEqual(ids(draw()), ids(table));
  }
  const head = wall(table).at(-1);
  assert.equal(hand(draw({type:'DRAW', player:0, card:wan(8)})).at(-1).uid, head.uid);
});

test('空墙不能暗杠、补杠或明杠，保留出牌、碰和过，有一张时允许杠', () => {
  const engine = new GameEngine();
  engine.start({seed: 33, dealer: 0});
  const ctx = engine.getContext();
  const player = ctx.players[0];
  player.hand = [1,1,1,1,3,4,5,6,7,8,9].map(wan);
  player.pengArea = [9,9,9].map(wan);
  ctx.table.lastDrawn = wan(9);
  const actions = () => getAvailableActions(player, ctx.table, ctx);
  const available = () => actions().map(a => a.type);
  ctx.table.wall = [wan(2)];
  const kongs = actions().filter(a => a.type.endsWith('_gang'));
  assert.deepEqual(kongs.map(a => a.type), ['an_gang','bu_gang']);
  ctx.table.wall = [];
  for (const kong of kongs) assert.equal(engine.play(0, kong).reason, 'illegal_action');
  assert.ok(available().includes('discard'));
  ctx.table.currentPhase = 'response';
  ctx.table.currentPlayer = 1;
  ctx.table.lastDiscard = wan(1);
  player.hand.shift();
  assert.ok(!available().includes('ming_gang'));
  assert.ok(available().includes('peng') && available().includes('pass'));
  ctx.table.wall = [wan(2)];
  assert.ok(available().includes('ming_gang'));
});

test('实际暗杠补牌消耗引擎数组首张，正常摸牌端不变', () => {
  const engine = new GameEngine();
  engine.start({seed: 4, dealer: 0});
  const ctx = engine.getContext();
  ctx.players[0].hand = [1,1,1,1,3,4,5,6,7,8,9,9,9,4].map(wan);
  ctx.table.wall = [wan(2),wan(5),wan(8)];
  assert.ok(engine.play(0, {type:'an_gang',cards:[1,1,1,1].map(wan)}).accepted);
  assert.deepEqual(ctx.table.lastDrawn, wan(2));
  assert.deepEqual(ctx.table.wall, [wan(5),wan(8)]);
});
