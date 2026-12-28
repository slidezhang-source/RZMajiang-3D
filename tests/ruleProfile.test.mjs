import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { GameEngine } = await vite.ssrLoadModule('@engine/engine');
const { createScoringRules } = await vite.ssrLoadModule('@engine/config/scoring');
const { seaBottomActive, validateGameRules } = await vite.ssrLoadModule('@engine/config/game');
const { calcOwnedJiScore, getBaoTingDiscards } = await vite.ssrLoadModule('@engine/core/rules');
const { calcPatternScore, multiHuSettlement } = await vite.ssrLoadModule('@engine/core/settlement');
const { createPlayer } = await vite.ssrLoadModule('@engine/core/table');
const { GameRoom } = await vite.ssrLoadModule('@server/GameRoom');
const { RULE_PRESETS, serializeRuleProfile, parseRuleProfile } = await vite.ssrLoadModule('@rz-client/rules/ruleProfiles');

test('三套预设和自定义值经过保存、重读和引擎初始化后保持一致', () => {
  for (const preset of RULE_PRESETS) {
    const saved = parseRuleProfile(serializeRuleProfile(preset));
    const engine = new GameEngine(saved);
    assert.deepEqual(engine.getScoringRules(), preset.scoringRules);
    assert.deepEqual(engine.getChickenRules(), preset.chickenRules);
  }
  const scoringRules = createScoringRules({
    fixedScores: { dan_diao: 17, qing_dan_diao: 66, di_long: 32, qiang_gang: 5 },
    suGuaDouEnabled: false,
  });
  const rules = parseRuleProfile(serializeRuleProfile({ ...RULE_PRESETS[1], scoringRules })).scoringRules;
  assert.equal(calcPatternScore(['dan_diao'], [], false, rules), 17);
  assert.equal(calcPatternScore(['di_long'], [], false, rules), 32);
  assert.equal(calcPatternScore(['qing_yi_se', 'dan_diao', 'bao_ting_hu'], ['qiang_gang'], false, rules), 91);
  assert.equal(calcPatternScore(['normal'], [], true, rules), 5);
  assert.equal(calcPatternScore(['qing_yi_se', 'dan_diao'], [], false), 40);
  assert.throws(() => createScoringRules({ fixedScores: { jinJi: -1 } }));
});

const wan = rank => ({ suit: 'wan', rank });
const tong = rank => ({ suit: 'tong', rank });
const tiao = rank => ({ suit: 'tiao', rank });

test('报听关闭时引擎不提供报听弃牌，海底按实际人数或最后一张判定', () => {
  const player = createPlayer(0);
  player.hand = [...[1,2,3,4,5,6,7,8,9].map(wan), tiao(2), tiao(3), tiao(4), tong(5), tong(7)];
  assert.ok(getBaoTingDiscards(player).length);
  player.gameRules = { ...validateGameRules(), baoTing: false };
  assert.deepEqual(getBaoTingDiscards(player), []);
  for (const [mode, count] of [['two', 2], ['three', 3], ['standard', 4]]) {
    const rules = { ...validateGameRules(), mode };
    rules.seaBottom.range = 'round';
    assert.equal(seaBottomActive(rules, count - 1), true);
    assert.equal(seaBottomActive(rules, count), false);
    rules.seaBottom.range = 'last';
    assert.equal(seaBottomActive(rules, 1), false);
    assert.equal(seaBottomActive(rules, 0), true);
  }
});

test('实际对局末张点炮按固定分加海底，杠分独立结算', () => {
  const engine = new GameEngine({
    gameRules: { ...validateGameRules(), seaBottom: { mustWin: true, multiplier: 1, range: 'last' } },
    scoringRules: { fixedScores: { seaBottom: 7 }, gangScores: { an: 19 } },
  });
  engine.start({ humanSeat: 1, dealer: 0, seed: 15 });
  const { players, table } = engine.getContext();
  players.forEach(player => { player.hand = []; });
  table.wall = [];
  table.currentPlayer = 0;
  table.currentPhase = 'discard';
  players[0].hand = [tong(5)];
  players[1].hand = [...[4,5,6,7,8,9].map(wan), tiao(1), tiao(2), tiao(3), tong(5)];
  players[1].gangArea = [{ type: 'an', cards: Array.from({ length: 4 }, () => wan(1)) }];
  let result;
  engine.on('settlement', event => { result = event.result; });
  assert.ok(engine.play(0, { type: 'discard', card: tong(5) }).accepted);
  assert.ok(engine.play(1, { type: 'hu' }).accepted);
  assert.equal(result.finalPatternScore, result.patternScore + 7);
  assert.equal(result.gangScores[1], 19);
});

test('一炮多响分别计组合分与海底，金鸡、冲锋鸡固定分只结一次', () => {
  const scores = createScoringRules({ fixedScores: { qing_qi_dui: 75, seaBottom: 8, jinJi: 6, chongFengJi: 9 } });
  const players = [0,1,2,3].map(createPlayer);
  const zeros = [0,0,0,0];
  const result = multiHuSettlement(players, [
    { playerId: 1, patterns: ['qing_yi_se','qi_dui'], specialHu: [] },
    { playerId: 2, patterns: ['normal'], specialHu: [] },
  ], 0, zeros, zeros, [false,true,true,false], { seaBottomMultiplier: 1, winningCard: tong(5) }, scores);
  assert.equal(result.huDetails[1].finalPatternScore, 83);
  assert.equal(result.huDetails[2].finalPatternScore, 13);
  const player = players[1];
  player.discardHistory = [tiao(1)];
  const records = [{ card: tiao(1), playerId: 1 }];
  assert.equal(calcOwnedJiScore(player, records, true, [tiao(1)], scores).score, 9);
});

test('房主一次提交整套配置，非法分值、越权和占座冲突均不会部分生效', () => {
  const messages = [];
  const connection = id => ({ id, send: message => messages.push(message) });
  const room = new GameRoom('123456', connection('host'), '房主');
  room.join(connection('guest'), '客人');
  const before = messages.length;
  const rules = { ...validateGameRules(), mode: 'two' };
  const preset = RULE_PRESETS[0];
  assert.throws(() => room.setGameRules(1, rules, preset.scoringRules));
  assert.throws(() => room.setGameRules(0, rules, { ...preset.scoringRules, fixedScores: { dan_diao: -1 } }));
  assert.equal(messages.length, before);
  room.addBot(0);
  assert.throws(() => room.setGameRules(0, rules, preset.scoringRules));
  room.sendRoomState(0);
  assert.equal(messages.at(-1).payload.seats.length, 4);
  assert.equal(messages.at(-1).payload.scoringRules.gangScores.ming, 5);
  room.removeBot(0, 2);
  room.setGameRules(0, rules, preset.scoringRules, preset.chickenRules);
  assert.equal(messages.at(-1).payload.seats.length, 2);
  assert.equal(messages.at(-1).payload.scoringRules.gangScores.ming, 3);
});

test('十三烂继承每套预设的报听分，关停和独立分数均可保存', () => {
  for (const preset of RULE_PRESETS) {
    const score = (key, rules) => calcPatternScore([key], [], false, rules);
    assert.equal(score('shi_san_lan', preset.scoringRules), score('bao_ting_hu', preset.scoringRules));
    const saved = parseRuleProfile(serializeRuleProfile({
      ...preset, schemaVersion: 3, name: '自定义规则',
      gameRules: { ...validateGameRules(preset.gameRules), shiSanLan: false },
      scoringRules: { ...preset.scoringRules, fixedScores: { shi_san_lan: 42 } },
    }));
    assert.equal(saved.gameRules.shiSanLan, false);
    assert.equal(score('shi_san_lan', saved.scoringRules), 42);
    assert.equal(score('bao_ting_hu', saved.scoringRules), preset.scoringRules.patternScores.bao_ting_hu);
  }
});

test('真实种子首摸可任选十四张，重连后本人显示唯一听张和分值，对家只看见十三烂', async () => {
  const { createInitialState, gameReducer } = await vite.ssrLoadModule('@rz-client/state/gameReducer');
  const { createPlayerGameView } = await vite.ssrLoadModule('@server/playerView');
  const { computeInteractionDerived, computeTingAnalysis } = await vite.ssrLoadModule('/src/core/selectors.ts');
  const engine = new GameEngine({
    gameRules: { ...validateGameRules(), baoTing: false },
    scoringRules: { fixedScores: { shi_san_lan: 37 } },
  });
  let pending;
  engine.on('decision:snapshot', event => { pending = event.snapshot; });
  engine.start({ seed: 55584943, humanSeat: 1 });
  const state = (id, decision) => gameReducer(createInitialState(id), {
    type: 'ONLINE_SYNC',
    view: createPlayerGameView({
      context: engine.getContext(), playerId: id, pendingDecision: decision, gameRevision: 1,
    }),
  });
  const interaction = view => computeInteractionDerived(view, false,
    { promptRevision: view.promptRevision, value: 'selecting' }, {}, true);
  const prompt = interaction(state(0, pending));
  assert.equal(prompt.handInteractionMode, 'bao_ting');
  assert.equal(prompt.baoTingActions.length, 14);
  assert(prompt.baoTingActions.every(a => a.shiSanLan));
  assert(engine.play(0, prompt.baoTingActions[0]).accepted);
  const self = state(0);
  const opponent = state(1).players.find(p => p.id === 0);
  assert(opponent.shiSanLan);
  assert.equal(opponent.shiSanLanWait, undefined);
  const { currentTingHint } = computeTingAnalysis(self, interaction(self),
    engine.getScoringRules(), engine.getChickenRules(), null);
  assert.equal(currentTingHint.waits.length, 1);
  assert.deepEqual(currentTingHint.waits[0].card, engine.getPlayer(0).shiSanLanWait);
  assert.deepEqual(currentTingHint.waits[0].patterns, ['shi_san_lan']);
  assert.equal(currentTingHint.waits[0].score, 37);
});
