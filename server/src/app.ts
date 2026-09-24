import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { env, projectRoot } from './config/env.js';
import { db } from './database/client.js';
import { AppError, errorHandler } from './utils/errors.js';
import { checkOrigin, passwordChanged, requireSession } from './auth/session.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { resourcesRouter } from './routes/resources.js';
import { attachmentsRouter } from './routes/attachments.js';
import { overviewRouter } from './routes/overview.js';
import { chatsRouter } from './routes/chats.js';
import { memberInfoRouter } from './routes/member-info.js';
import { inventoryRouter } from './routes/inventory.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
      },
    },
  }),
);
app.use(cors({ origin: new URL(env.CLIENT_URL).origin, credentials: true }));
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());
app.get('/api/health', async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
});
app.use(
  '/api',
  (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  },
  checkOrigin,
  rateLimit({
    windowMs: 60000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMIT', message: 'Zu viele Anfragen. Bitte kurz warten.' } },
  }),
);
app.use('/api/auth', authRouter);
app.use('/api', requireSession, passwordChanged);
app.use('/api/users', usersRouter);
app.use('/api/chats', chatsRouter);
app.use('/api/member-info', memberInfoRouter);
app.use('/api/inventory', inventoryRouter);
app.use('/api/attachments', attachmentsRouter);
app.use('/api', overviewRouter, resourcesRouter);
app.use('/api', () => {
  throw new AppError(404, 'NOT_FOUND', 'Bereich nicht gefunden.');
});
const clientDirectory = resolve(projectRoot, 'client/dist');
if (existsSync(clientDirectory)) {
  app.use('/assets', express.static(resolve(clientDirectory, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(clientDirectory, { index: false }));
  app.get('/{*path}', (_req, res) => {
    res.sendFile(resolve(clientDirectory, 'index.html'));
  });
}
app.use(errorHandler);
