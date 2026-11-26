import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import { computeInlineScriptHash, fetchMetadataGuard, securityHeaders } from './middleware/security.js';
import { initSocketServer } from './socket/index.js';
import { bindNotificationIO } from './services/notifications.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import postRoutes from './routes/posts.js';
import announcementRoutes from './routes/announcements.js';
import groupRoutes from './routes/groups.js';
import resourceRoutes from './routes/resources.js';
import messageRoutes, { bindMessageIO } from './routes/messages.js';
import notificationRoutes from './routes/notifications.js';
import aiRoutes from './routes/ai.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  app.use(securityHeaders);
  app.use(
    cors({
      origin: [env.clientUrl, `http://localhost:${env.port}`, 'http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'unify-api', timestamp: new Date().toISOString() });
  });

  app.use('/api', fetchMetadataGuard);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/posts', postRoutes);
  app.use('/api/announcements', announcementRoutes);
  app.use('/api/groups', groupRoutes);
  app.use('/api/resources', resourceRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/admin', adminRoutes);

  // Serve persisted local upload fallbacks when Cloudinary credentials are pending
  const uploadsDir = path.resolve(__dirname, 'uploads');
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsDir));

  // Serve built React app if present
  const clientDist = path.resolve(__dirname, '../client/dist');
  if (fs.existsSync(clientDist)) {
    const indexHtmlPath = path.join(clientDist, 'index.html');
    const rawHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
    const inlineHashes = rawHtml ? computeInlineScriptHash(rawHtml) : [];

    app.use(express.static(clientDist, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      if (inlineHashes.length > 0) {
        const csp = [
          `script-src 'self' ${inlineHashes.join(' ')}`,
          "object-src 'none'",
          "base-uri 'none'",
          "frame-ancestors 'none'",
        ].join('; ');
        res.setHeader('Content-Security-Policy', csp);
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.statusCode || err.status || 500;
    if (status >= 500) {
      console.error('[UNIFY API Error]', err);
    }
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

async function startServer() {
  const warnings = validateEnv();
  for (const w of warnings) console.warn(`[WARN] ${w}`);

  await connectDB();
  console.log('[UNIFY] Connected to MongoDB');

  const app = createApp();
  const httpServer = http.createServer(app);
  const io = initSocketServer(httpServer);
  bindNotificationIO(io);
  bindMessageIO(io);

  httpServer.listen(env.port, () => {
    console.log(`[UNIFY] API & Socket.IO server listening on http://localhost:${env.port}`);
  });
}

if (process.argv[1] === __filename) {
  startServer().catch((err) => {
    console.error('[UNIFY] Fatal startup error:', err);
    process.exit(1);
  });
}
