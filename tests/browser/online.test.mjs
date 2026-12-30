import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createServer } from 'vite';

test('WebKit 触屏联机大厅、洗牌后掷骰开墙发牌、刷新激活声音与横屏满局续玩', async t => {
  const require = createRequire(import.meta.url);
  try { require.resolve('playwright'); } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return t.skip('需安装 Playwright 和 WebKit');
  }
  const { webkit, devices } = require('playwright');
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    cacheDir: 'node_modules/.vite-online-tests',
    optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react-dom', 'react/jsx-dev-runtime', 'three', 'cannon-es'] },
  });
  t.after(() => server.close());
  const { createOnlineServer } = await server.ssrLoadModule('/src/server/onlineServer.ts');
  const { GameRoom } = await server.ssrLoadModule('@server/GameRoom');
  const { getRoomMetaState } = await server.ssrLoadModule('/src/server/roomExtensions.ts');
  let room;
  const start = GameRoom.prototype.startGame;
  GameRoom.prototype.startGame = function (id) {
    room = this;
    getRoomMetaState(this).nextDealer = 0;
    return start.call(this, id);
  };
  t.after(() => { GameRoom.prototype.startGame = start; });
  const online = createOnlineServer({ port: 0 });
  const { port } = await online.listen();
  t.after(() => online.close());
  server.config.server.proxy['/game-ws'].target = 'ws://127.0.0.1:' + port;
  await server.listen();
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const packs = new Set();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.url().endsWith('.mp3')) packs.add(path);
  });
  const events = [];
  page.on('websocket', ws => {
    ws.on('framesent', ({ payload }) => events.push(JSON.parse(payload).type));
    ws.on('framereceived', ({ payload }) => {
      const m = JSON.parse(payload);
      events.push(m.type === 'game_event' ? m.payload.type : m.type);
    });
  });
  await page.addInitScript(() => {
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(...args) {
        super(...args);
        if (this.url.includes('/game-ws')) window.roomSocket = this;
      }
    };
  });
  await page.goto(server.resolvedUrls.local[0] + '?room=123456');
  const button = name => page.getByRole('button', { name, exact: true });
  const tap = name => button(name).tap({ timeout: 10000 });
  // tap 会自动滚动，先验证按钮完整可见且中心没有被其他层遮住。
  async function checkReachable(name) {
    const target = button(name);
    await target.waitFor({ timeout: 5000 });
    assert.ok(await target.evaluate(el => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight &&
        el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
    }), name + ' 应在首屏可点击');
  }
  assert.equal(await page.getByLabel('房间码', { exact: true }).inputValue(), '123456');
  await page.locator('.rz3d-preload dialog').waitFor({ state: 'hidden' });
  assert.equal(packs.size, 1, '空大厅只请求本人语音');
  await checkReachable('创建房间');
  await checkReachable('加入房间');
  await page.getByRole('button', { name: /建房设置/ }).tap();
  await tap('16局');
  await tap('完成');
  const allPacks = page.waitForRequest(req => req.url().endsWith('.mp3') && packs.size === 4);
  await tap('创建房间');
  for (let n = 0; n < 3; n++) await tap('添加人机');
  await page.locator('.hall-seats select').nth(2).waitFor();
  await checkReachable('开始牌局');
  await allPacks;
  assert.equal(packs.size, 4, '补齐座位后预加载所有已使用音色');
  // 主动中断传输，验证无需刷新即可恢复同一房间，且不重复建房。
  const previous = await roomCodeFromPage();
  function roomCodeFromPage() {
    return page.evaluate(() => JSON.parse(localStorage.getItem('rzmajiang-online-resume')).roomCode);
  }
  await page.evaluate(() => window.roomSocket.close());
  await page.getByText('正在恢复连接…').waitFor();
  await page.getByText('正在恢复连接…').waitFor({ state: 'hidden' });
  assert.equal(await roomCodeFromPage(), previous);
  assert.equal(events.filter(e => e === 'room_created').length, 1);
  await page.getByRole('button', { name: /房间设置/ }).tap();
  assert.equal(await page.getByLabel('自定义对局次数').inputValue(), '16');
  await tap('完成');
  await page.evaluate(async () => {
    const { TileIdentityTracker } = await import('/src/core/tileMapper.ts');
    const build = TileIdentityTracker.prototype.buildDescriptors;
    TileIdentityTracker.prototype.buildDescriptors = function (params) {
      const tiles = build.call(this, params);
      const self = tiles.filter(t => t.zone === 'hand' && t.side === 0);
      window.hand = {
        flat: self.filter(t => t.subIndex === 1).length,
        interactive: self.filter(t => t.interaction).length,
        waiting: params.state.waitingForHuman,
      };
      return tiles;
    };
  });
  await tap('开始牌局');
  await page.locator('.rz3d-cut-caption').waitFor({ timeout: 12000 });
  assert.ok(!events.includes('opening_ready'));
  await page.locator('.rz3d-cut-caption').waitFor({ state: 'hidden', timeout: 12000 });
  assert.ok(events.includes('opening_ready'), events.join(','));
  assert.ok(events.indexOf('game_started') < events.indexOf('opening_ready'));
  assert.ok(!events.slice(0, events.indexOf('opening_ready')).some(e => e === 'discard' || e === 'decision_required'));
  await page.waitForFunction(() => window.hand?.waiting && window.hand.interactive === 14);
  // 模拟上一局的自摸事件和房间结算状态，续局则走真实的房间准备与发牌流程。
  room.sendGameEvent(0, { type: 'hu', player: 0, isSelfDraw: true, card: { suit: 'wan', rank: 3 } }, 1);
  room.status = 'settled';
  room.clearDecisionTimer(0);
  room.broadcastRoomState();
  await page.waitForFunction(() => window.hand?.flat === 14);
  const rematchIndex = events.length;
  room.setReady(0, true);
  await page.locator('[data-shuffling="true"]').waitFor({ timeout: 5000 });
  await page.locator('.rz3d-cut-caption').waitFor({ timeout: 14000 });
  assert.ok(!events.slice(rematchIndex).includes('opening_ready'));
  await page.waitForFunction(() => window.hand?.waiting && window.hand.interactive === 14 && window.hand.flat === 0);
  const next = events.slice(rematchIndex);
  assert.ok(next.includes('opening_ready'), next.join(','));
  assert.ok(next.indexOf('opening_ready') < next.indexOf('decision_required'));
  await page.reload();
  await page.locator('[data-game-table="true"] canvas').first().waitFor({ timeout: 15000 });
  await page.evaluate(async () => {
    const { tableAudio } = await import('/src/core/tableAudio.ts');
    window.audio = tableAudio;
  });
  await page.touchscreen.tap(422, 194);
  // 先等首次触摸真正完成激活，避免 suspend 与首次 resume 竞争。
  const running = () => page.waitForFunction(() =>
    window.audio.context?.state === 'running' && window.audio.context.currentTime > 0,
    null, { timeout: 4000 });
  await running();
  await page.evaluate(async () => {
    await window.audio.context.suspend();
    window.dispatchEvent(new Event('pageshow'));
  });
  await running();
  assert.equal(events.filter(e => e === 'opening_ready').length, 2);

  // 构造满局房间，让长账本和续局按钮在同一张小屏上竞争高度。
  room.clearDecisionTimer(0);
  room.status = 'settled';
  const meta = getRoomMetaState(room);
  meta.roundsPlayedInSeries = meta.roundLimit;
  for (let i = 0; i < meta.roundLimit; i++) {
    room.ledger.games.push({ id: String(i), seed: i, playedAt: Date.now(),
      winners: [1], paymentType: 'zimo', scores: [-1, 3, -1, -1] });
  }
  room.broadcastRoomState();
  await page.getByRole('button', { name: /^总得分/ }).tap();
  await checkReachable('继续游戏');
  assert.match(await page.locator('.ledger-pages article').first().innerText(), /人机B自摸/);
  assert.ok(await page.locator('.ledger-pages').evaluate(el => el.scrollHeight > el.clientHeight));
  await tap('继续游戏');
  await checkReachable('确认继续（16局）');
  await page.setViewportSize({ width: 667, height: 320 });
  await checkReachable('返回');
  await checkReachable('确认继续（16局）');
  await tap('返回');
  await tap('继续游戏');
  await tap('8局');
  await tap('确认继续（8局）');
  await page.locator('[data-shuffling="true"]').waitFor({ timeout: 5000 });
  assert.ok(events.includes('continue_series'));
  assert.equal(meta.roundLimit, 8);
  assert.deepEqual(errors, []);
});
