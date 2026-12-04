import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

function json5TextPlugin(): Plugin {
  return {
    name: 'rzmajiang-json5-text',
    enforce: 'pre',
    transform(source, id) {
      const filePath = id.split('?', 1)[0];
      if (!filePath.endsWith('.json5')) return null;
      return {
        code: `export default ${JSON.stringify(source)};`,
        map: null,
      };
    },
  };
}

/**
 * 在项目工作区内部缓存单机快照与 AI 决策记录，避免沙箱环境访问 ~/.majiang 报 HTTP 500。
 */
function localSnapshotEndpointPlugin(): Plugin {
  const snapshotDir = path.resolve(__dirname, '.snapshots');
  return {
    name: 'rzmajiang-local-snapshots',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/snapshots') && !req.url?.startsWith('/api/agent-decisions')) {
          next();
          return;
        }
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const bodyText = Buffer.concat(chunks).toString('utf8');
          await mkdir(snapshotDir, { recursive: true });
          if (bodyText && req.url !== '/api/snapshots/session') {
            const payload = JSON.parse(bodyText) as { fileName?: string; yaml?: string };
            if (payload.fileName && payload.yaml) {
              const safeName = path.basename(payload.fileName);
              await writeFile(path.join(snapshotDir, safeName), payload.yaml, 'utf8');
            }
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, sessionDirectory: snapshotDir }));
        } catch {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        }
      });
    },
  };
}

const rzRoot = path.resolve(__dirname, 'node_modules/rzmajiang');

export default defineConfig({
  base: './',
  plugins: [json5TextPlugin(), react(), localSnapshotEndpointPlugin()],
  optimizeDeps: {
    exclude: ['rzmajiang'],
    esbuildOptions: {
      loader: {
        '.json5': 'text',
      },
    },
  },
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@engine': path.join(rzRoot, 'Engine'),
      '@agent': path.join(rzRoot, 'Agent'),
      '@rz-client': path.join(rzRoot, 'Client/src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/agent-api': {
        target: process.env.MAHJONG_AGENT_CLIENT_TARGET || 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(/^\/agent-api/, ''),
      },
    },
  },
});
