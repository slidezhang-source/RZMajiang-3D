import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());

const voicePacks = await vite.ssrLoadModule('/src/core/voicePacks.ts');
const roomExtensions = await vite.ssrLoadModule('/src/server/roomExtensions.ts');
const { GameRoom } = await vite.ssrLoadModule('@server/GameRoom');

test('四套语音素材完整存在且 32 段切片严格递增、无重叠、不越界', () => {
  assert.equal(voicePacks.DEFAULT_VOICE_PACK, 'female-crisp');
  assert.equal(voicePacks.VOICE_PACK_OPTIONS.length, 4);

  for (const option of voicePacks.VOICE_PACK_OPTIONS) {
    const filePath = path.join(rootDir, 'src', 'assets', 'voices', `${option.id}.mp3`);
    assert.equal(existsSync(filePath), true, `缺少语音文件: ${filePath}`);

    const clips = voicePacks.VOICE_CLIP_RANGES[option.id];
    const duration = voicePacks.VOICE_PACK_DURATIONS[option.id];
    assert.equal(clips.length, voicePacks.VOICE_CLIP_COUNT);
    for (let i = 0; i < clips.length; i += 1) {
      const [start, end] = clips[i];
      assert.ok(start >= 0 && end > start && end <= duration, `${option.id}#${i} 越界`);
      if (i > 0) {
        assert.ok(start >= clips[i - 1][1], `${option.id}#${i} 与前一段重叠`);
      }
    }
  }
});

test('牌面与碰/杠/报听/胡了/自摸均映射到正确的切片索引', () => {
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'discard', card: { suit: 'tong', rank: 1 } }), 0);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'discard', card: { suit: 'tong', rank: 9 } }), 8);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'discard', card: { suit: 'tiao', rank: 1 } }), 9);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'discard', card: { suit: 'tiao', rank: 9 } }), 17);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'discard', card: { suit: 'wan', rank: 1 } }), 18);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'discard', card: { suit: 'wan', rank: 9 } }), 26);

  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'peng' }), 27);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'ming_gang' }), 28);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'an_gang' }), 28);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'bu_gang' }), 28);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'bao_ting' }), 29);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'dian_pao_hu' }), 30);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'zimo' }), 31);
  assert.equal(voicePacks.resolveVoiceClipIndex({ action: 'draw', card: { suit: 'wan', rank: 1 } }), undefined);
});

test('默认按座位分配四种不同音色，本人默认为清脆女声', () => {
  const initial = voicePacks.defaultSeatVoices(0);
  assert.equal(initial[0], 'female-crisp');
  assert.equal(new Set(Object.values(initial)).size, 4);

  const custom = voicePacks.defaultSeatVoices(2, 'male-deep');
  assert.equal(custom[2], 'male-deep');
  assert.equal(new Set(Object.values(custom)).size, 4);
});

test('联机房间支持玩家自选语音并通过 roomState 广播同步给全桌', () => {
  roomExtensions.installRoomExtensions();
  const sent = [];
  const makeConn = (id) => ({
    id,
    send(msg) {
      sent.push({ id, msg });
    },
  });

  const room = new GameRoom('123456', makeConn('c0'), '房主');
  const guest = room.join(makeConn('c1'), '好友');
  assert.equal(guest.selfPlayerId, 1);

  roomExtensions.setRoomSeatVoice(room, 0, 'male-deep');
  roomExtensions.setRoomSeatVoice(room, 1, 'female-soft');

  const viewForHost = room.roomStateFor(0);
  const viewForGuest = room.roomStateFor(1);
  assert.equal(viewForHost.seatVoices[0], 'male-deep');
  assert.equal(viewForHost.seatVoices[1], 'female-soft');
  assert.equal(viewForGuest.seats[0].voicePack, 'male-deep');
  assert.equal(viewForGuest.seats[1].voicePack, 'female-soft');

  assert.throws(() => roomExtensions.setRoomSeatVoice(room, 0, 'invalid-pack'), /不支持的语音类型/);

  room.addBot(0, 'balanced');
  const afterBot = room.roomStateFor(0);
  assert.notEqual(afterBot.seats[2].voicePack, 'male-deep');
  assert.notEqual(afterBot.seats[2].voicePack, 'female-soft');
});
