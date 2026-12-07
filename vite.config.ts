import fs from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const GSTATIC_MODELS_BASE = 'https://www.gstatic.com/aistudio/starter-apps/desk-racer/models';
const GLB_FILES = [
  'desk_props.glb',
  'kart_1to87.glb',
  'room_environment.glb',
  'track_coaster.glb',
];

function fetchGstaticModelsOnBuild(): Plugin {
  let outDir = 'dist';
  return {
    name: 'fetch-gstatic-models-on-build',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir || 'dist';
    },
    async closeBundle() {
      const assetsModelsDir = path.resolve(outDir, 'assets/models');
      const apiModelsDir = path.resolve(outDir, 'api/gstatic-models');
      await Promise.all([
        fs.mkdir(assetsModelsDir, { recursive: true }),
        fs.mkdir(apiModelsDir, { recursive: true }),
      ]);

      await Promise.all(
        GLB_FILES.map(async (file) => {
          const url = `${GSTATIC_MODELS_BASE}/${file}`;
          const res = await fetch(url);
          if (!res.ok) {
            throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
          }
          const buffer = Buffer.from(await res.arrayBuffer());
          await Promise.all([
            fs.writeFile(path.join(assetsModelsDir, file), buffer),
            fs.writeFile(path.join(apiModelsDir, file), buffer),
          ]);
        })
      );
    },
  };
}

const GSTATIC_MODELS_PATH = '/aistudio/starter-apps/desk-racer/models';

// Only proxy the known GLB files. Rejects path traversal ('..', encoded
// '%2e%2e' / '%2f', backslashes) and drops query strings by construction.
function safeModelsRewrite(prefix: RegExp) {
  return (reqPath: string) => {
    const rest = reqPath.replace(prefix, '').split('?')[0].split('#')[0];
    let file = '';
    try {
      file = decodeURIComponent(rest).replace(/^\/+/, '');
    } catch {
      file = '';
    }
    if (!GLB_FILES.includes(file)) {
      return `${GSTATIC_MODELS_PATH}/__not_found__.glb`;
    }
    return `${GSTATIC_MODELS_PATH}/${file}`;
  };
}

const gstaticModelsProxy = {
  '/api/gstatic-models': {
    target: 'https://www.gstatic.com',
    changeOrigin: true,
    rewrite: safeModelsRewrite(/^\/api\/gstatic-models/),
  },
  '/assets/models': {
    target: 'https://www.gstatic.com',
    changeOrigin: true,
    rewrite: safeModelsRewrite(/^\/assets\/models/),
  },
};

function onlineLeaderboardPlugin(): Plugin {
  const dbPath = path.resolve(process.cwd(), '.red_truck_dealer_leaderboard.json');

  async function readBoard() {
    try {
      const raw = await fs.readFile(dbPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async function writeBoard(entries: Array<Record<string, unknown>>) {
    await fs.writeFile(dbPath, JSON.stringify(entries, null, 2), 'utf8');
  }

  function attachMiddleware(middlewares: { use: Function }) {
    middlewares.use('/api/leaderboard', async (req: any, res: any, next: Function) => {
      if (req.method === 'GET') {
        const board = await readBoard();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ entries: board.slice(0, 20) }));
        return;
      }
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString();
          if (body.length > 16384) body = body.slice(0, 16384);
        });
        req.on('end', async () => {
          try {
            const payload = JSON.parse(body || '{}');
            const cleanName = String(payload.driverName || 'AGENT-X')
              .replace(/[^a-zA-Z0-9 _.-]/g, '')
              .trim()
              .slice(0, 16) || 'AGENT-X';
            const score = Math.max(0, Math.min(99999999, Math.round(Number(payload.score) || 0)));
            const level = Math.max(1, Math.min(999, Math.round(Number(payload.level) || 1)));
            const dayName = String(payload.dayName || 'MONDAY').slice(0, 14);
            const truckColor = String(payload.truckColor || '#d0121e').slice(0, 16);
            const servedTotal = Math.max(0, Math.round(Number(payload.servedTotal) || 0));

            const board = await readBoard();
            const entry = {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              driverName: cleanName,
              score,
              level,
              dayName,
              truckColor,
              servedTotal,
              updatedAt: Date.now(),
            };
            board.push(entry);
            board.sort((a: any, b: any) => (b.score - a.score) || (b.level - a.level) || (a.updatedAt - b.updatedAt));
            const top20 = board.slice(0, 20);
            await writeBoard(top20);
            const rank = top20.findIndex((item: any) => item.id === entry.id) + 1;

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, rank: rank > 0 ? rank : null, entries: top20 }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Invalid leaderboard payload' }));
          }
        });
        return;
      }
      next();
    });
  }

  return {
    name: 'red-truck-dealer-leaderboard',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [fetchGstaticModelsOnBuild(), onlineLeaderboardPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(process.cwd(), 'index.html'),
        seattlePreview: path.resolve(process.cwd(), 'seattle-preview.html'),
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    proxy: gstaticModelsProxy,
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
    proxy: gstaticModelsProxy,
  },
});
