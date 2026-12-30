import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { expireSeats } = await vite.ssrLoadModule('/src/server/onlineServer.ts');
const { departSeat, endRoomSeries, getRoomMetaState } = await vite.ssrLoadModule('/src/server/roomExtensions.ts');
const { isOpening, openingReady, dropOpeningWaiter } = await vite.ssrLoadModule('/src/server/roundGate.ts');
const { RoomManager } = await vite.ssrLoadModule('@server/RoomManager');

function setup() {
  const messages = [];
  const conn = id => ({ id, send: msg => messages.push(msg) });
  const rooms = new RoomManager();
  const room = rooms.createRoom(conn('a'), '甲');
  return { room, rooms, conn, messages };
}

test('等待中的离线房主到期后移交房主，最后一席到期后释放房号', () => {
  const { room, rooms, conn } = setup();
  room.join(conn('b'), '乙');
  room.disconnect('a');
  const offline = new Map([[room, new Map([[0, 100]])]]);
  expireSeats(offline, 99);
  assert.equal(room.getOccupiedCount(), 2);
  expireSeats(offline, 100);
  assert.equal(room.getOccupiedCount(), 1);
  assert.equal(room.roomStateFor(1).seats[1].isHost, true);
  room.disconnect('b');
  offline.set(room, new Map([[1, 200]]));
  expireSeats(offline, 200);
  assert.equal(offline.size, 0);
  assert.equal(rooms.deleteClosedRooms(), 1);
  assert.equal(rooms.getByCode(room.roomCode), undefined);
});

test('满局退出的座位回大厅时释放，原有机器人保留，退出凭证失效', () => {
  const { room, conn } = setup();
  const guest = room.join(conn('b'), '乙');
  room.addBot(0);
  room.addBot(0);
  room.status = 'settled';
  const meta = getRoomMetaState(room);
  assert.throws(() => endRoomSeries(room, 0), /未到/);
  meta.roundsPlayedInSeries = meta.roundLimit;
  departSeat(room, 1);
  assert.throws(() => room.resume(conn('c'), guest.resumeToken), /凭证无效/);
  endRoomSeries(room, 0);
  assert.equal(room.getOccupiedCount(), 3);
  assert.equal(room.join(conn('d'), '丁').selfPlayerId, 1);
});

test('开局掉线解除等待，禁止中途清账，房主退出移交，最后一人退出停止计时', () => {
  const { room, conn, messages } = setup();
  const guest = room.join(conn('b'), '乙');
  room.addBot(0);
  room.addBot(0);
  room.setReady(1, true);
  getRoomMetaState(room).nextDealer = 0;
  room.startGame(0);
  assert.throws(() => endRoomSeries(room, 0), /未到/);
  assert.equal(room.getStatus(), 'playing');
  openingReady(room, 0, messages.find(m => m.type === 'state_sync').payload.round.id);
  assert.ok(isOpening(room));
  room.disconnect('b');
  dropOpeningWaiter(room, 1);
  assert.ok(!isOpening(room));
  assert.ok(messages.some(m => m.type === 'decision_required'));
  room.resume(conn('c'), guest.resumeToken);
  departSeat(room, 0);
  assert.equal(room.roomStateFor(1).seats[1].isHost, true);
  assert.equal(room.roomStateFor(1).seats[0].control, 'bot');
  departSeat(room, 1);
  assert.equal(room.getStatus(), 'closed');
  assert.equal(room.game, null);
  assert.equal(room.decisionTimers.size, 0);
});
