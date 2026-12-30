// 需安装 Playwright 和 WebKit。使用全局安装时运行
// NODE_PATH="$(npm root -g)" node --test tests/browser/tableFrame.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createServer } from 'vite';

async function tablePage(t) {
  const require = createRequire(import.meta.url);
  try {
    require.resolve('playwright');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return t.skip('浏览器测试需要 Playwright 和 WebKit');
  }
  const { webkit, devices } = require('playwright');
  // 测试从空白页动态导入牌桌，避免 Vite 在首帧中途发现新依赖并重新加载。
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: ['three', 'cannon-es'] },
    cacheDir: 'node_modules/.vite-table-tests',
  });
  t.after(() => server.close());
  await server.listen();
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });
  await page.route('**/table-frame.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<meta name="viewport" content="width=device-width,initial-scale=1"><div class="rz3d-canvas-host"></div>',
  }));
  await page.goto(server.resolvedUrls.local[0] + 'table-frame.html');

  return page;
}

test('触屏降分辨率时保留已绘制的牌桌，窗口变化只在绘制时调整画布', async t => {
  const page = await tablePage(t);
  if (!page) return;
  const result = await page.evaluate(async () => {
    await import('/src/ui/hud.css');
    const { MahjongWorld } = await import('/src/world/MahjongWorld.ts');
    const world = new MahjongWorld({ onHoverCardChange() {}, onTileTrigger() {} });
    const host = document.querySelector('.rz3d-canvas-host');
    world.attach(host, true);
    world.rollDie(2, 4, () => {});
    const canvas = world.renderer.domElement;
    const gl = world.renderer.getContext();
    // 用固定帧间隔触发真实的降分辨率逻辑，在浏览器合成前读取画布中心。
    function frame(now) {
      cancelAnimationFrame(world.rafId);
      world.loop(now);
    }
    for (let i = 1; i <= 15; i++) frame(i * 100);
    const before = canvas.width;
    frame(1600);
    const after = canvas.width;
    const pixel = new Uint8Array(4);
    gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

    const observer = new MutationObserver(() => {});
    observer.observe(canvas, { attributeFilter: ['width', 'height'] });
    window.dispatchEvent(new Event('resize'));
    frame(1700);
    const redundantWrites = observer.takeRecords().length;
    host.style.width = '720px';
    window.dispatchEvent(new Event('resize'));
    const pending = canvas.width;
    frame(1800);
    const resized = canvas.width;
    world.dispose();
    return { before, after, alpha: pixel[3], redundantWrites, pending, resized };
  });
  assert.equal(result.before, 844 * 2);
  assert.equal(result.after, 844 * 1.75);
  assert.ok(result.alpha > 0, '降分辨率后牌桌变为全透明');
  assert.equal(result.redundantWrites, 0);
  assert.equal(result.pending, result.after);
  assert.equal(result.resized, 720 * 1.75);
});

test('可听手牌共享相同大小和材质的菱标，出牌后清除标记', async t => {
  const page = await tablePage(t);
  if (!page) return;
  const result = await page.evaluate(async () => {
    const { PhysicalTilePool } = await import('/src/world/PhysicalTilePool.ts');
    const pool = new PhysicalTilePool({ playTileClack() {} }, () => {});
    const state = {
      hoveredHandIndex: null, touchSelectedHandIndex: null, draggedHandIndex: null,
      dragOffsetWorld: null, tileSize: 'large', elapsed: 0,
    };
    const hand = [0, 1, 2].map(uid => ({
      uid, visible: true, card: { suit: 'wan', rank: uid ? 6 : 3 }, faceDown: false,
      zone: 'hand', side: 0, playerId: 0, slotIndex: uid, subIndex: 0, groupTotal: 3,
      highlight: 'none', hasTingMarker: uid > 0,
    }));
    function seals() {
      const visible = [];
      pool.group.traverseVisible(obj => { if (obj.isSprite) visible.push(obj); });
      return visible;
    }
    pool.syncDescriptors(hand, state);
    pool.tick(1 / 60, 0, state);
    const initial = seals();
    const uniform = initial.length === 2 && initial[0].material === initial[1].material &&
      initial[0].scale.equals(initial[1].scale);
    const idle = !pool.decorationsMoving;
    hand[1].zone = 'pending_discard';
    for (const tile of hand) tile.hasTingMarker = false;
    pool.syncDescriptors(hand, state);
    const remaining = seals().length;
    pool.dispose();
    return { uniform, idle, remaining };
  });
  assert.deepEqual(result, { uniform: true, idle: true, remaining: 0 });
});

test('捉鸡共享绿釉和红釉，流光持续刷新，换局后恢复普通牌并停止重绘', async t => {
  const page = await tablePage(t);
  if (!page) return;
  const result = await page.evaluate(async () => {
    const { PhysicalTilePool } = await import('/src/world/PhysicalTilePool.ts');
    const pool = new PhysicalTilePool({ playTileClack() {} }, () => {});
    const card = { suit: 'tiao', rank: 1 };
    const base = pool.factory.getMaterials(card);
    const opts = {
      hoveredHandIndex: null, touchSelectedHandIndex: null, draggedHandIndex: null,
      dragOffsetWorld: null, tileSize: 'large', elapsed: 0,
    };
    const tile = {
      uid: 0, visible: true, card, faceDown: false, zone: 'hand', side: 0, playerId: 0,
      slotIndex: 0, subIndex: 1, groupTotal: 1,
    };
    function show(highlight, elapsed) {
      pool.syncDescriptors([{ ...tile, highlight }], { ...opts, elapsed });
      pool.tick(1 / 60, elapsed, opts);
      return pool.entities[0].tileMesh.material;
    }
    const green = show('chicken_chang', 0);
    const revealing = pool.decorationsMoving;
    const sameGreen = show('chicken_fan', 1) === green;
    const settled = !pool.decorationsMoving;
    const red = show('chicken_chong', 2);
    const charge = pool.decorationsMoving;
    const sameRed = show('chicken_ze', 3) === red;
    const responsibility = pool.decorationsMoving;
    const ash = show('chicken_reverse', 4);
    const matte = !pool.decorationsMoving;
    const gold = show('chicken_gold', 5);
    const mesh = pool.entities[0].tileMesh;
    const glow = pool.decorationsMoving && mesh.children.some(child => child.visible);
    const cleared = show('none', 6) === base && !pool.decorationsMoving &&
      !mesh.children.some(child => child.visible);
    show('chicken_chang', 7);
    const restarted = pool.decorationsMoving;
    pool.dispose();
    return { variants: new Set([base, green, red, ash, gold]).size, sameGreen, sameRed,
      revealing, settled, charge, responsibility, matte, glow, cleared, restarted };
  });
  assert.deepEqual(result, { variants: 5, sameGreen: true, sameRed: true, revealing: true,
    settled: true, charge: true, responsibility: true, matte: true, glow: true, cleared: true, restarted: true });
});

test('横屏操作按钮在手牌和菱标上方，切换视角和牌面大小后仍能触摸', async t => {
  const page = await tablePage(t);
  if (!page) return;
  await page.evaluate(async () => {
    await import('/src/ui/hud.css');
    await import('/src/ui/paper/live.css');
    const { MahjongWorld } = await import('/src/world/MahjongWorld.ts');
    document.body.style.margin = '0';
    document.body.innerHTML = `
      <div class="rz3d-stage ink-layout" style="height:100dvh">
        <div class="rz3d-canvas-host"></div>
        <div class="rz3d-action-zone ink-actions" data-prompt="response">
          <div aria-live="polite"><div><button data-action="peng">碰</button></div></div>
        </div>
      </div>`;
    const world = new MahjongWorld({ onHoverCardChange() {}, onTileTrigger() {} });
    world.attach(document.querySelector('.rz3d-canvas-host'), true);
    window.table = world;
    window.taps = 0;
    document.querySelector('button').onclick = () => window.taps++;
  });
  const button = page.locator('[data-action=peng]');
  for (const camera of ['play', 'top']) {
    for (const size of ['large', 'standard']) {
      const boundaries = await page.evaluate(({ camera, size }) => {
        window.table.setCameraMode(camera);
        window.table.setTileSize(size);
        const zone = document.querySelector('.rz3d-action-zone');
        const rect = () => document.querySelector('button').getBoundingClientRect();
        zone.dataset.prompt = 'response';
        const response = rect().bottom;
        zone.dataset.prompt = 'discard';
        const { top, bottom, height } = rect();
        const canvas = document.querySelector('canvas').getBoundingClientRect();
        return { response, top, bottom, height, canvasTop: canvas.top, canvasBottom: canvas.bottom };
      }, { camera, size });
      const { response, top, bottom, height, canvasTop, canvasBottom } = boundaries;
      assert.ok(canvasTop < top && bottom < response && response < canvasBottom - 30, JSON.stringify(boundaries));
      assert.ok(height >= 44);
      await button.tap();
    }
  }
  assert.equal(await page.evaluate(() => { window.table.dispose(); return window.taps; }), 4);
});
