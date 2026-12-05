import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { SERVER_CONFIG } from './server/config.ts';
import { createApiRouter } from './server/routes.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  // Mount server API routes
  app.use('/api', createApiRouter());

  // Error handler for multer / JSON payloads
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Request failed';
      res.status(400).json({ error: msg });
      return;
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  app.listen(SERVER_CONFIG.port, SERVER_CONFIG.host, () => {
    console.log(`Echo Nexus server listening on http://${SERVER_CONFIG.host}:${SERVER_CONFIG.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Echo Nexus server:', err);
  process.exit(1);
});
