import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MODEL_NAME, PORT } from './server/config/constants.ts';
import { requireFirebaseAuth } from './server/middleware/auth.ts';
import { configureExpressSecurity } from './server/middleware/security.ts';
import { createPromptsRouter } from './server/routes/prompts.ts';
import { createStudiosRouter } from './server/routes/studios.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createServer() {
  const app = express();
  configureExpressSecurity(app);
  app.use(express.json({ limit: '1mb' }));

  // Protected AI studio APIs (Firebase Auth verified before any cache or validation)
  app.use('/api/prompts', requireFirebaseAuth, createPromptsRouter());
  app.use('/api/studios', requireFirebaseAuth, createStudiosRouter());

  // Public health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, model: MODEL_NAME, version: '2.0' });
  });

  // Ensure unknown API routes return JSON 404 rather than SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe JSON parse & payload error handling (prevents stack traces on malformed/oversized JSON)
  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: express.NextFunction
    ) => {
      if (!err) {
        next();
        return;
      }
      const errObj = err as { type?: string; status?: number };
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
        res.status(413).json({ error: 'Request payload exceeds the 1 MB limit.' });
        return;
      }
      console.error(
        '[Server Middleware Error]',
        err instanceof Error ? err.name : 'UnexpectedError'
      );
      res.status(500).json({
        error: 'We could not process that request right now. Please try again shortly.',
      });
    }
  );

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build artifacts not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prompt Master 2.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error(
    'Failed to start server:',
    err instanceof Error ? err.name : 'StartupError'
  );
  process.exit(1);
});
