import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

// 上游结算总览和逐家明细内部都固定生成座位名，尚未开放昵称参数。
function settlementNamesPlugin(): Plugin {
  return {
    name: 'rzmajiang-settlement-names',
    enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0].endsWith('/rzmajiang/Client/src/components/SettlementModal.tsx')) return;
      const fallback = 'settlementPlayerNames(selfPlayerId)';
      if (!code.includes(fallback)) this.warn('上游结算组件已变化，请检查联机昵称显示');
      return code.replaceAll(fallback, '(result.displayNames ?? ' + fallback + ')');
    },
  };
}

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

import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * 提供 /health 健康检查（校验 PID 与构建 Commit）并在工作区缓存单机快照与 AI 决策记录。
 */
function localRuntimePlugin(): Plugin {
  const snapshotDir = path.resolve(__dirname, '.snapshots');

  const middleware = async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const url = req.url?.split('?', 1)[0] ?? '';

    if (req.method === 'GET' && url === '/health') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          service: 'rzmajiang-3d',
          status: 'ok',
          pid: process.pid,
          buildCommit: process.env.MAHJONG_BUILD_COMMIT ?? 'unknown',
        }),
      );
      return;
    }

    if (
      !url.startsWith('/api/snapshots') &&
      !url.startsWith('/api/agent-decisions')
    ) {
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
      if (bodyText && url !== '/api/snapshots/session') {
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
  };

  return {
    name: 'rzmajiang-local-runtime',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

const rzRoot = path.resolve(__dirname, 'node_modules/rzmajiang');
const agentProxy = {
  '/agent-api': {
    target: process.env.MAHJONG_AGENT_CLIENT_TARGET || 'http://127.0.0.1:8787',
    changeOrigin: true,
    rewrite: (requestPath: string) => requestPath.replace(/^\/agent-api/, ''),
  },
};
const onlineProxy = {
  '/game-ws': {
    target: process.env.MAHJONG_ONLINE_CLIENT_TARGET || 'ws://127.0.0.1:8788',
    ws: true,
    changeOrigin: true,
  },
};

export default defineConfig({
  base: './',
  plugins: [settlementNamesPlugin(), json5TextPlugin(), react(), localRuntimePlugin()],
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
      '@server': path.join(rzRoot, 'Server'),
      '@rz-client': path.join(rzRoot, 'Client/src'),
    },
  },
  build: {
    rollupOptions: {
      input: { game: "index.html", effects: "effects.html", original: "original-effect.html", hud: "hud.html" },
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
    allowedHosts: true,
    proxy: { ...agentProxy, ...onlineProxy },
  },
  preview: {
    host: '0.0.0.0',
    port: 5993,
    strictPort: true,
    allowedHosts: true,
    proxy: { ...agentProxy, ...onlineProxy },
  },
});
