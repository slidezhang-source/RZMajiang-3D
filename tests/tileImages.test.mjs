import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('贴图加载共享进行中的请求，PNG 和 SVG 都失败后允许重试，成功后复用', async t => {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { tileImage } = await vite.ssrLoadModule('/src/world/tileImages.ts');
  const urls = [];
  globalThis.window = { setTimeout };
  globalThis.Image = class {
    set src(url) {
      urls.push(url);
      queueMicrotask(() => urls.length <= 2 ? this.onerror() : this.onload());
    }
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.Image;
  });
  const first = tileImage('1wan');
  assert.equal(tileImage('1wan'), first);
  assert.equal(await first, null);
  const recovered = await tileImage('1wan');
  assert.ok(recovered);
  assert.equal(await tileImage('1wan'), recovered);
  assert.deepEqual(urls.map(url => url.split('.').at(-1)), ['png', 'svg', 'png']);
});
