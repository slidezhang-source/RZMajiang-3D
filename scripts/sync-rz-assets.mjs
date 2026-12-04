import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rzRoot = path.join(rootDir, 'node_modules', 'rzmajiang');

if (!existsSync(rzRoot)) {
  console.log('[sync-rz-assets] node_modules/rzmajiang 尚未就绪，跳过资源同步。');
  process.exit(0);
}

const tilesSrc = path.join(rzRoot, 'Client', 'public', 'tiles');
const tilesDest = path.join(rootDir, 'public', 'tiles');

if (existsSync(tilesSrc)) {
  mkdirSync(path.dirname(tilesDest), { recursive: true });
  cpSync(tilesSrc, tilesDest, { recursive: true, force: true });
  console.log('[sync-rz-assets] 已同步麻将牌面与牌背贴图 -> public/tiles');
}

const voiceSrc = path.join(rzRoot, 'Client', 'src', 'assets', 'table-voice.wav');
const voiceDest = path.join(rootDir, 'public', 'audio', 'table-voice.wav');

if (existsSync(voiceSrc)) {
  mkdirSync(path.dirname(voiceDest), { recursive: true });
  cpSync(voiceSrc, voiceDest, { force: true });
  console.log('[sync-rz-assets] 已同步牌桌语音 -> public/audio/table-voice.wav');
}
