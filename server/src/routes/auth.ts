import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '../database/client.js';
import { audit } from '../services/audit.js';
import { dummyHash, hashPassword, normalizeName, verifyPassword } from '../auth/password.js';
import {
  clearSessionCookie,
  csrfToken,
  requireSession,
  setSessionCookie,
  tokenHash,
} from '../auth/session.js';
import { nameSchema, passwordSchema } from '../../../shared/validation.js';
import { AppError } from '../utils/errors.js';

export const authRouter = Router();
const makeLimit = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: { code: 'RATE_LIMIT', message: 'Zu viele Versuche. Bitte später erneut versuchen.' },
    },
  });
authRouter.post('/login', makeLimit(), async (req, res) => {
  const body = z
    .object({ icName: nameSchema, password: z.string().min(1).max(128) })
    .strict()
    .parse(req.body);
  const user = await db.user.findUnique({ where: { normalizedName: normalizeName(body.icName) } });
  const valid = await verifyPassword(user?.passwordHash ?? (await dummyHash), body.password);
  if (!user || !valid || user.status !== 'AKTIV')
    throw new AppError(
      401,
      'LOGIN_FAILED',
      'Name oder Passwort ist nicht korrekt oder der Zugang ist gesperrt.',
    );
  const token = randomBytes(32).toString('hex');
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'user:' + user.id}))`;
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    if (current.passwordHash !== user.passwordHash || current.status !== 'AKTIV')
      throw new AppError(
        401,
        'LOGIN_FAILED',
        'Name oder Passwort ist nicht korrekt oder der Zugang ist gesperrt.',
      );
    await tx.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } });
    await tx.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await tx.session.create({
      data: {
        tokenHash: tokenHash(token),
        userId: user.id,
        expiresAt: new Date(Date.now() + 12 * 3600000),
      },
    });
    await audit(
      tx,
      { id: user.id, icName: user.icName, rank: user.rankId },
      {
        action: 'LOGIN',
        area: 'accounts',
        entityType: 'users',
        entityId: user.id,
        description: `${user.icName} hat sich angemeldet.`,
      },
    );
  });
  setSessionCookie(res, token);
  res.json({ csrfToken: csrfToken(token) });
});
authRouter.get('/me', requireSession, (req, res) => {
  res.json({ user: req.user, csrfToken: csrfToken(req.sessionToken!) });
});
authRouter.post('/logout', requireSession, async (req, res) => {
  await db.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { id: req.sessionId } });
    await audit(tx, req.user!, {
      action: 'LOGOUT',
      area: 'accounts',
      entityType: 'users',
      entityId: req.user!.id,
      description: `${req.user!.icName} hat sich abgemeldet.`,
    });
  });
  clearSessionCookie(res);
  res.json({ ok: true });
});
authRouter.post('/change-password', requireSession, makeLimit(), async (req, res) => {
  const body = z
    .object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema })
    .strict()
    .parse(req.body);
  const user = await db.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await verifyPassword(user.passwordHash, body.currentPassword)))
    throw new AppError(400, 'PASSWORD', 'Das bisherige Passwort stimmt nicht.');
  if (body.currentPassword === body.newPassword)
    throw new AppError(400, 'PASSWORD', 'Bitte ein anderes Passwort wählen.');
  const passwordHash = await hashPassword(body.newPassword);
  const token = randomBytes(32).toString('hex');
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'user:' + user.id}))`;
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    if (
      current.passwordHash !== user.passwordHash ||
      current.status !== 'AKTIV' ||
      !(await tx.session.findUnique({ where: { id: req.sessionId } }))
    )
      throw new AppError(401, 'UNAUTHORIZED', 'Bitte erneut anmelden.');
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.session.create({
      data: {
        userId: user.id,
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + 12 * 3600000),
      },
    });
    await audit(tx, req.user!, {
      action: 'PASSWORD_CHANGE',
      area: 'accounts',
      entityType: 'users',
      entityId: user.id,
      description: `${user.icName} hat das Passwort geändert.`,
    });
  });
  setSessionCookie(res, token);
  res.json({ csrfToken: csrfToken(token) });
});
