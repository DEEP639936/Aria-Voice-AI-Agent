import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer } from 'ws';
import { IS_PROD, PORT } from './server/env';
import { attachLiveSession } from './server/liveSession';
import { registerApiRoutes } from './server/routes';

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  registerApiRoutes(app);

  const server = http.createServer(app);

  // Sharing port 3000 with HTTP avoids CORS/proxy issues in the preview iframe.
  const wss = new WebSocketServer({ server, path: '/ws/live' });
  wss.on('connection', (ws) => {
    attachLiveSession(ws);
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aria server listening on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    wss.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start Aria server:', err);
  process.exit(1);
});
