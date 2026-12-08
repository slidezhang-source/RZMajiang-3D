import { build } from 'esbuild';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entryFile = path.join(rootDir, 'node_modules', 'rzmajiang', 'Server', 'server.ts');
const outDir = path.join(rootDir, 'dist-server');
const outFile = path.join(outDir, 'online-server.mjs');

if (!existsSync(entryFile)) {
  console.error('[build-online-server] 未找到上游联机服务端源码:', entryFile);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [entryFile],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'esm',
  sourcemap: true,
  external: ['ws', 'json5'],
  loader: {
    '.json5': 'text',
  },
});

console.log('[build-online-server] 已构建联机服务端 -> dist-server/online-server.mjs');
