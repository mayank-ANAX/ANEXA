import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { initRealtime } from './server/realtime.ts';
import { coreRouter } from './server/routes/core.ts';
import { eventsRouter } from './server/routes/events.ts';
import { judgingRouter } from './server/routes/judging.ts';
import { ecosystemRouter } from './server/routes/ecosystem.ts';
import { superAdminRouter } from './server/routes/superadmin.ts';
import { orgOwnerRouter } from './server/routes/orgOwner.ts';
import { orgAdminRouter } from './server/routes/orgAdmin.ts';
import { eventOrganizerRouter } from './server/routes/eventOrganizer.ts';
import { participantRouter } from './server/routes/participant.ts';
import { judgePortalRouter } from './server/routes/judgePortal.ts';
import { sponsorPortalRouter } from './server/routes/sponsorPortal.ts';
import { db } from './server/db.ts';

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Basic security headers appropriate for AI Studio iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Lightweight sanitized API telemetry for Developer Center
  app.use('/api/v1', (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/superadmin/developer') || req.path === '/health') return;
      db.data.apiLogs.unshift({
        id: `api_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        method: req.method,
        path: req.path.slice(0, 120),
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
        createdAt: new Date().toISOString(),
      });
      if (db.data.apiLogs.length > 150) {
        db.data.apiLogs = db.data.apiLogs.slice(0, 150);
      }
    });
    next();
  });

  // Health endpoint
  app.get('/api/v1/health', (_req, res) => {
    res.json({ status: 'ok', service: 'anexa-api', timestamp: new Date().toISOString() });
  });

  // Mount modular REST API routers under /api/v1
  app.use('/api/v1', coreRouter);
  app.use('/api/v1', eventsRouter);
  app.use('/api/v1', judgingRouter);
  app.use('/api/v1', ecosystemRouter);
  app.use('/api/v1', superAdminRouter);
  app.use('/api/v1', orgOwnerRouter);
  app.use('/api/v1', orgAdminRouter);
  app.use('/api/v1', eventOrganizerRouter);
  app.use('/api/v1', participantRouter);
  app.use('/api/v1', judgePortalRouter);
  app.use('/api/v1', sponsorPortalRouter);

  // Unknown API route handler
  app.use('/api/v1', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[ANEXA API Error]', err.message);
    res.status(500).json({ error: 'Internal server error.' });
  });

  // Attach authenticated Socket.IO server
  initRealtime(server);

  const isProd = process.env.NODE_ENV === 'production' || !fs.existsSync(path.resolve(process.cwd(), 'src/main.tsx'));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ANEXA server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ANEXA server:', err);
  process.exit(1);
});
