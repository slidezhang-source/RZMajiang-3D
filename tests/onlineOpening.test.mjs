import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { installRoomExtensions, getRoomMetaState } = await vite.ssrLoadModule('/src/server/roomExtensions.ts');
const { openingReady, isOpening, OPENING_TIMEOUT_MS } = await vite.ssrLoadModule('/src/server/roundGate.ts');
const { dealingView } = await vite.ssrLoadModule('/src/core/onlineOpening.ts');
const { GameRoom } = await vite.ssrLoadModule('@server/GameRoom');
const { gameReducer, createInitialState } = await vite.ssrLoadModule('@rz-client/state/gameReducer');
const { TileIdentityTracker } = await vite.ssrLoadModule('/src/core/tileMapper.ts');
installRoomExtensions();

function setup(t, dealer = 0, exchange = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const messages = [];
  const conn = id => ({ id, send: msg => messages.push({ ...msg, to: id }) });
  const room = new GameRoom('123456', conn('a'), '甲', { disconnectGraceMs: 1, decisionTimeoutMs: 100 });
  const guest = room.join(conn('b'), '乙');
  room.addBot(0);
  room.addBot(0);
  if (exchange) room.setExchangeRules(0, { mode: 'equal', count: 3, source: 'players', sameSuit: false });
  room.setReady(1, true);
  getRoomMetaState(room).nextDealer = dealer;
  room.startGame(0);
  const view = to => messages.findLast(m => m.type === 'state_sync' && m.to === to).payload;
  const decisions = () => messages.filter(m => m.type === 'decision_required');
  return { messages, room, guest, conn, view, decisions, id: view('a').round.id };
}

test('两端同一庄家和骰点，只能看到自己的发牌批次，最后一批恢复真实牌数', t => {
  const { room, view, decisions, id } = setup(t);
  for (const to of ['a', 'b']) {
    const v = view(to);
    const round = v.round;
    assert.equal(round.id, id);
    assert.equal(round.dealer, 0);
    assert.equal(round.points, view('a').round.points);
    assert.ok(round.points >= 1 && round.points <= 6);
    assert.equal(round.steps.length, 17);
    assert.equal(v.revealedSeed, null);
    assert.equal(v.pendingDecision, null);
    for (const step of round.steps) {
      assert.equal(step.cards?.length, step.playerId === v.selfPlayerId ? step.count : undefined);
    }
    const state = gameReducer(createInitialState(), { type: 'ONLINE_SYNC', view: v });
    const before = dealingView(state, round, 0);
    assert.equal(before.wallRemaining, 108);
    assert.ok(before.players.every(p => p.handCount === 0));
    const end = dealingView(state, round, round.steps.length);
    assert.equal(end.wallRemaining, v.wallRemaining);
    assert.deepEqual(end.players.map(p => p.handCount), [14, 13, 13, 13]);
    assert.deepEqual(end.players[v.selfPlayerId].hand.map(card => JSON.stringify(card)).sort(),
      v.self.hand.map(card => JSON.stringify(card)).sort());
    assert.ok(end.players.filter(p => p.id !== v.selfPlayerId).every(p => p.hand === null));
  }
  openingReady(room, 0, id);
  openingReady(room, 0, id);
  openingReady(room, 1, 'old');
  t.mock.timers.tick(9000);
  assert.equal(decisions().length, 0);
  openingReady(room, 1, id);
  assert.equal(decisions().length, 1);
  assert.equal(view('a').round.steps, undefined);
  assert.ok(view('a').pendingDecision);
  assert.equal(view('b').pendingDecision, null);
});

test('人机坐庄时等待全员完成再开始计时，超时也能推进', t => {
  const { room, messages, id } = setup(t, 2);
  const discards = () => messages.filter(m => m.payload.type === 'discard');
  openingReady(room, 1, id);
  t.mock.timers.tick(OPENING_TIMEOUT_MS - 1);
  assert.equal(discards().length, 0);
  assert.ok(isOpening(room));
  t.mock.timers.tick(1);
  assert.ok(!isOpening(room));
  t.mock.timers.tick(501);
  assert.ok(discards().length > 0);
});

test('换牌、切托管和断线重连不绕过开局等待', t => {
  const { room, decisions, view, conn, guest, id } = setup(t, 1, true);
  room.setTrusteeship(0, true);
  room.disconnect('b');
  t.mock.timers.tick(2000);
  room.resume(conn('c'), guest.resumeToken);
  assert.equal(view('c').round.id, id);
  assert.equal(view('c').pendingDecision, null);
  assert.equal(decisions().length, 0);
  openingReady(room, 0, id);
  openingReady(room, 1, id);
  assert.equal(decisions().length, 1);
  assert.equal(decisions()[0].payload.snapshot.phase, 'exchange');
  assert.equal(view('c').openingExchange.submitted.length, 0);
});

test('自摸、点炮和一炮多响续局，胡牌家在本人及他人视角均站立，手牌恢复操作', t => {
  const { view, room, id } = setup(t);
  openingReady(room, 0, id);
  openingReady(room, 1, id);
  for (const to of ['a', 'b']) {
    for (const action of ['zimo', 'dian_pao_hu']) {
      const v = view(to);
      let state = createInitialState(v.selfPlayerId);
      for (const player of action === 'zimo' ? [0] : [0, 1]) {
        state = gameReducer(state, { type: 'LOG_EVENT', player, action, card: v.self.hand[0] });
      }
      state = gameReducer(state, { type: 'RESET' });
      state = gameReducer(state, { type: 'ONLINE_SYNC', view: v });
      const tiles = new TileIdentityTracker().buildDescriptors({
        state, exchangeSelectedIndices: [], ting: { discardTingHints: new Map() },
        interaction: { canDiscard: to === 'a', handInteractionMode: 'normal', baoTingActions: [],
          legalDiscards: v.self.hand.map(card => ({ card })) },
      }).filter(d => d.zone === 'hand');
      assert.ok(tiles.every(d => d.subIndex === 0));
      assert.equal(tiles.filter(d => d.interaction?.canPlay).length, to === 'a' ? 14 : 0);
    }
  }
});
