import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const load = id => vite.ssrLoadModule(id);
const { decideExpert } = await load('@engine/agent/expert');
const { cardKey } = await load('@engine/types/card');
const { GameRoom } = await load('@server/GameRoom');
const { GameSession } = await load('@server/GameSession');
const { createPlayer } = await load('@engine/core/table');
const { createDecisionSnapshot } = await load('@engine/snapshot');
const { AI_HINT_STRATEGY_OPTIONS } = await load('@rz-client/agent/agentHint');
const { createPlayerDecisionConfigs } = await load('@rz-client/agent/config');
const { decideWithLocalAlgorithm } = await load('@rz-client/agent/localAlgorithmDecision');
const { DEFAULT_RULE_PRESET: preset } = await load('@rz-client/rules/ruleProfiles');
const { computeTingAnalysis } = await load('/src/core/selectors.ts');

test('见杠五单机提示、联机人机和超时托管使用同一版本的专家', () => {
  assert.equal(preset.id, 'jian-gang-five');
  assert.deepEqual(AI_HINT_STRATEGY_OPTIONS, [{ profile: 'expert', label: '专家' }]);
  const configs = createPlayerDecisionConfigs(() => 'balanced');
  assert.ok(Object.values(configs).every(c => c.profile === 'expert'));
  const room = new GameRoom('123456', { id: 'host', send() {} }, '房主');
  room.addBot(0);
  assert.equal(room.roomStateFor(0).seats[1].strategy, 'expert');
  const game = new GameSession({ playerIds: () => [], sendGameEvent() {}, sendState() {}, decisionRequired() {} }, preset);
  game.start(143);
  const s = [0, 1, 2, 3].map(id => game.getPendingDecision(id)).find(Boolean);
  const hint = decideWithLocalAlgorithm(s, configs[s.playerId], '3d');
  assert.equal(hint.response.model, 'guizhou-expert-v1');
  assert.deepEqual(hint.action, decideExpert(s).action);
  assert.equal(hint.action.type, 'discard');
  assert.ok(game.submitFallback(s.playerId, s.decisionId).accepted);
  assert.deepEqual(game.getPlayerView(s.playerId).discardRecords.at(-1).card, hint.action.card);
});

test('描金方印只比较当前玩家本次决策中能听的合法舍牌', () => {
  const hand = ['123456', '23455', '789'].flatMap((ranks, i) =>
    [...ranks].map(rank => ({ rank: Number(rank), suit: ['wan', 'tiao', 'tong'][i] })));
  const players = [0, 1, 2, 3].map(createPlayer);
  players[0].hand = hand;
  const table = { currentPlayer: 0, currentPhase: 'discard', dealer: 0, turnCount: 10,
    gameRules: preset.gameRules, wall: Array(30).fill(null), lastDrawn: hand.at(-1) };
  const available = hand.map(card => ({ type: 'discard', card }));
  const snapshot = createDecisionSnapshot({ table, players }, 0, available, 11);
  const state = {
    selfPlayerId: 0, decisionId: 11, snapshots: [snapshot], availableActions: available,
    players: players.map(p => ({ ...p, pengCards: [], gangEntries: [], discards: [] })),
    publicDiscardRecords: [], gameRules: preset.gameRules, phase: 'playing', lastDrawnIndex: 13,
  };
  const interaction = { selfPlayer: state.players[0], canDiscard: true, handInteractionMode: 'discard' };
  const analyze = () => computeTingAnalysis(state, interaction, preset.scoringRules, preset.chickenRules, null);
  const { discardTingHints, bestKey } = analyze();
  const choices = available.filter(a => discardTingHints.has(cardKey(a.card)));
  assert.ok(choices.length > 1);
  assert.equal(bestKey, cardKey(decideExpert(snapshot, choices).action.card));
  state.snapshots = [{ ...snapshot, playerId: 1 }, { ...snapshot, decisionId: 10 }];
  assert.equal(analyze().bestKey, null);
});
