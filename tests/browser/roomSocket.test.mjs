import assert from 'node:assert/strict';
import { once, on } from 'node:events';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createServer } from 'vite';

test('同一席位只能有一个有效连接，旧端关闭后新端仍能操作，退出后房间失效', { timeout: 10000 }, async t => {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { createOnlineServer } = await vite.ssrLoadModule('/src/server/onlineServer.ts');
  const { ONLINE_PROTOCOL_VERSION } = await vite.ssrLoadModule('@server/protocol');
  const server = createOnlineServer({ host: '127.0.0.1', port: 0 });
  const { port, path } = await server.listen();
  t.after(() => server.close());
  async function connect() {
    const ws = new WebSocket('ws://127.0.0.1:' + port + path);
    const messages = on(ws, 'message', { signal: t.signal });
    await once(ws, 'open');
    let id = 0;
    return {
      ws,
      send(type, payload = {}) {
        ws.send(JSON.stringify({ protocolVersion: ONLINE_PROTOCOL_VERSION, commandId: String(++id), type, payload }));
      },
      async read(type) {
        for (;;) {
          const { value: [raw] } = await messages.next();
          const data = JSON.parse(raw);
          if (data.type === type) return data.payload;
          assert.notEqual(data.type, 'error', data.payload.message);
        }
      },
    };
  }
  const first = await connect();
  first.send('create_room', { nickname: '甲' });
  const binding = await first.read('room_created');
  const closed = once(first.ws, 'close');
  const active = await connect();
  active.send('resume_room', binding);
  const current = await active.read('room_resumed');
  assert.notEqual(binding.resumeToken, current.resumeToken);
  assert.equal((await first.read('error')).code, 'SESSION_REPLACED');
  assert.equal((await closed)[0], 4001);
  await active.read('room_state');
  active.send('add_bot');
  const state = await active.read('room_state');
  assert.equal(state.seats[0].connected, true);
  assert.equal(state.seats[1].control, 'bot');
  active.send('resume_room', binding);
  assert.equal((await active.read('error')).code, 'RESUME_REJECTED');
  active.send('leave_room');
  active.send('resume_room', current);
  assert.equal((await active.read('error')).message, '房间不存在');
});
