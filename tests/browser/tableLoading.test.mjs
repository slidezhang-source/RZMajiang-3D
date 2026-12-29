// 与 tableFrame.test.mjs 一样，需安装 Playwright 和 WebKit。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createServer } from 'vite';

test('移动端两套加载动画无需画布，减少动态效果时仍显示实际进度', async t => {
  const require = createRequire(import.meta.url);
  try {
    require.resolve('playwright');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return t.skip('浏览器测试需要 Playwright 和 WebKit');
  }
  const { webkit, devices } = require('playwright');
  // 单独挂载加载页，避免将牌桌预热创建的 WebGL 上下文计入动画。
  const server = await createServer({
    appType: 'custom',
    server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
    optimizeDeps: {
      noDiscovery: true,
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
    cacheDir: 'node_modules/.vite-loader-tests',
  });
  t.after(() => server.close());
  await server.listen();
  const browser = await webkit.launch();
  t.after(() => browser.close());
  const page = await browser.newPage(devices['iPhone 13']);
  const html = await server.transformIndexHtml(
    '/loading.html',
    `
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <div id="root"></div>
    <script type="module">
      import { createElement } from 'react';
      import { createRoot } from 'react-dom/client';
      import TableLoading from '/src/ui/loading/TableLoading.tsx';
      const root = createRoot(document.getElementById('root'));
      window.draw = (theme, progress) => root.render(createElement(TableLoading, { theme, progress }));
    </script>
  `,
  );
  await page.route('**/loading.html', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => {
    window.contexts = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      window.contexts.push(type);
      return getContext.call(this, type, ...args);
    };
  });
  await page.goto(server.resolvedUrls.local[0] + 'loading.html');
  for (const theme of ['tiles', 'dice']) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(theme => window.draw(theme, 15), theme);
    const dialog = page.locator('dialog[open][data-loading-theme="' + theme + '"]');
    await dialog.getByRole('progressbar').waitFor();
    const images = dialog.locator('img');
    assert.equal(await images.count(), theme === 'tiles' ? 4 : 3);
    await images.evaluateAll(nodes => Promise.all(nodes.map(node => node.decode())));
    assert.ok(await dialog.evaluate(node => node.getAnimations({ subtree: true }).length > 0));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(theme => window.draw(theme, 95), theme);
    await dialog.getByText('即将入座').waitFor();
    assert.equal(await dialog.getByRole('progressbar').getAttribute('aria-valuenow'), '95');
    assert.equal(await dialog.evaluate(node => node.getAnimations({ subtree: true }).length), 0);
  }
  assert.deepEqual(await page.evaluate(() => window.contexts), []);
});
