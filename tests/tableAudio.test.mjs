import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { tableAudio } = await vite.ssrLoadModule('/src/core/tableAudio.ts');
const { createMultiSeatTableVoice } = await vite.ssrLoadModule('/src/core/useTableVoice.ts');
const { SpatialAudioManager } = await vite.ssrLoadModule('/src/world/AudioManager.ts');

test('刷新后触摸释放解锁，音效与语音共享上下文，前台恢复、资源重试和关闭重建', async t => {
  const win = new EventTarget();
  const doc = new EventTarget();
  const previousFetch = globalThis.fetch;
  let contexts = 0, fetches = 0, voices = 0, clacks = 0;
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} };
  const node = { connect() { return this; }, stop() {}, disconnect() {} };
  win.AudioContext = class {
    state = 'suspended';
    currentTime = 0;
    constructor() { contexts++; }
    async resume() { this.state = 'running'; }
    async close() { this.state = 'closed'; }
    async decodeAudioData() { return { duration: 100 }; }
    createBufferSource() { return { ...node, start: () => voices++ }; }
    createOscillator() { return { ...node, frequency: param, start: () => clacks++ }; }
    createGain() { return { ...node, gain: param }; }
    createBiquadFilter() { return { ...node, frequency: param, Q: param }; }
  };
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.fetch = async () => ({ ok: ++fetches > 1, arrayBuffer: async () => new ArrayBuffer(1) });
  const voice = createMultiSeatTableVoice();
  const fx = new SpatialAudioManager();
  const unbind = tableAudio.bind(voice.unlock, () => {});
  t.after(() => {
    unbind();
    voice.dispose();
    delete globalThis.window;
    delete globalThis.document;
    globalThis.fetch = previousFetch;
  });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const pack = 'female-crisp';
  fx.playTileClack();
  voice.play(pack, 0);
  win.dispatchEvent(new Event('touchend'));
  await flush();
  assert.equal(clacks, 1);
  assert.equal(voices, 0);
  voice.play(pack, 0);
  await flush();
  assert.equal(fetches, 2);
  assert.equal(voices, 1);
  assert.equal(contexts, 1);
  tableAudio.context.state = 'interrupted';
  voice.play(pack, 1);
  doc.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.equal(voices, 2);
  assert.equal(contexts, 1);
  tableAudio.context.state = 'closed';
  win.dispatchEvent(new Event('pageshow'));
  assert.equal(contexts, 2);
  assert.equal(tableAudio.context.state, 'running');
  tableAudio.context.state = 'suspended';
  let stale = false;
  tableAudio.whenRunning(() => { stale = true; }, 1);
  await new Promise(resolve => setTimeout(resolve, 10));
  win.dispatchEvent(new Event('pointerup'));
  assert.equal(stale, false);
});
