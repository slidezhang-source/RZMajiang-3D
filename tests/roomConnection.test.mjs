import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { RoomConnection, retryDelay } = await vite.ssrLoadModule('/src/core/roomConnection.ts');
const { ONLINE_PROTOCOL_VERSION } = await vite.ssrLoadModule('@server/protocol');

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sockets = [];
  const pending = [], status = [], resets = [];
  const binding = { roomId: 'abc', roomCode: '123456', resumeToken: 'first', selfPlayerId: 0 };
  let stored = JSON.stringify(binding);
  class Socket extends EventTarget {
    static OPEN = 1;
    sent = [];
    readyState = 0;
    constructor() { super(); sockets.push(this); }
    async open() {
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
      await Promise.resolve();
    }
    send(text) { this.sent.push(JSON.parse(text)); }
    close() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
    receive(type, payload) {
      this.dispatchEvent(new MessageEvent('message', {
        data: JSON.stringify({ type, payload, protocolVersion: ONLINE_PROTOCOL_VERSION }),
      }));
    }
  }
  const globals = {
    WebSocket: Socket,
    window: { location: { host: 'localhost', protocol: 'http:' } },
    localStorage: {
      getItem: () => stored, setItem: (_, value) => { stored = value; }, removeItem: () => { stored = null; },
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  }
  const client = new RoomConnection({
    pending: value => pending.push(value), message() {},
    status: (...args) => status.push(args), reset: error => resets.push(error),
  });
  t.after(client.dispose);
  client.resume();
  return { sockets, client, pending, status, resets, binding, saved: () => JSON.parse(stored) };
}

test('恢复须等服务端确认，旧连接消息无效，凭证过期停止重试', async t => {
  const { client, sockets, status, resets, saved, binding } = setup(t);
  const first = sockets[0];
  await first.open();
  assert.equal(first.sent[0].type, 'resume_room');
  assert.deepEqual(status.at(-1), [false, true]);
  assert.equal(client.send('start_game', {}), false);
  first.receive('room_resumed', { ...binding, resumeToken: 'new' });
  assert.deepEqual(status.at(-1), [true, false]);
  first.close();
  client.resume();
  await sockets[1].open();
  assert.equal(sockets[1].sent[0].payload.resumeToken, 'new');
  first.receive('room_resumed', binding);
  assert.equal(saved().resumeToken, 'new');
  sockets[1].receive('error', { code: 'RESUME_REJECTED', message: '房间不存在' });
  assert.equal(saved(), null);
  assert.deepEqual(resets, ['房间不存在']);
  t.mock.timers.tick(60000);
  assert.equal(sockets.length, 2);
});

test('重复提交只发送一次，拒绝后同步，确认超时只恢复房间而不重发动作', async t => {
  const { client, sockets, pending, binding } = setup(t);
  const socket = sockets[0];
  await socket.open();
  socket.receive('room_resumed', binding);
  assert.ok(client.send('submit_action', {}));
  assert.equal(client.send('submit_action', {}), false);
  const commandId = socket.sent.at(-1).commandId;
  socket.receive('command_result', { commandId, accepted: false });
  assert.equal(socket.sent.at(-1).type, 'request_sync');
  assert.equal(client.send('submit_action', {}), false);
  socket.receive('state_sync', {});
  assert.deepEqual(pending, [true, false]);
  assert.ok(client.send('submit_action', {}));
  t.mock.timers.tick(10000);
  t.mock.timers.tick(1000);
  await sockets[1].open();
  assert.deepEqual(sockets[1].sent.map(m => m.type), ['resume_room']);
  sockets[1].receive('room_resumed', binding);
  assert.equal(pending.at(-1), false);
});

test('发送时断网仍可退出，清理本地凭证、重试定时器和待确认状态', async t => {
  const { client, sockets, pending, binding, saved } = setup(t);
  await sockets[0].open();
  sockets[0].receive('room_resumed', binding);
  sockets[0].readyState = 3;
  assert.equal(client.send('submit_action', {}), false);
  client.leave();
  t.mock.timers.tick(60000);
  assert.equal(sockets.length, 1);
  assert.equal(saved(), null);
  assert.equal(pending.at(-1), false);
  for (const [i, max] of [1000, 2000, 4000, 8000, 15000, 15000].entries()) {
    const delay = retryDelay(i);
    assert.ok(delay >= max * 0.8 && delay <= max);
  }
});

test('确认成功解除发送锁，旧标签被替换时保留新标签凭证', async t => {
  const { client, sockets, pending, binding, saved } = setup(t);
  const socket = sockets[0];
  await socket.open();
  socket.receive('room_resumed', binding);
  client.send('submit_action', {});
  socket.receive('command_result', { commandId: socket.sent.at(-1).commandId, accepted: true });
  assert.deepEqual(pending, [true, false]);
  t.mock.timers.tick(15000);
  assert.equal(sockets.length, 1);
  localStorage.setItem('rzmajiang-online-resume', JSON.stringify({ ...binding, resumeToken: 'other' }));
  socket.receive('error', { code: 'SESSION_REPLACED', message: '已在其他页面恢复' });
  assert.equal(saved().resumeToken, 'other');
  t.mock.timers.tick(60000);
  assert.equal(sockets.length, 1);
});
