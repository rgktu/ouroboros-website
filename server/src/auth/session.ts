import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { db } from '../database/client.js';
import { env } from '../config/env.js';
import type { SessionUser } from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
    sessionId?: string;
    sessionToken?: string;
  }
}
export const cookieName = env.NODE_ENV === 'production' ? '__Host-ouroboros' : 'ouroboros';
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const csrfToken = (token: string) =>
  createHmac('sha256', env.SESSION_SECRET).update(`csrf:${token}`).digest('hex');
const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
};
export const setSessionCookie = (res: Response, token: string) =>
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: 12 * 60 * 60 * 1000 });
export const clearSessionCookie = (res: Response) => res.clearCookie(cookieName, cookieOptions);

export const requireSession: RequestHandler = async (req, _res, next) => {
  const token: unknown = req.cookies?.[cookieName];
  if (typeof token !== 'string' || token.length !== 64)
    throw new AppError(401, 'UNAUTHORIZED', 'Bitte anmelden.');
  const session = await db.session.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { user: { include: { rank: { include: { permissions: true } }, permissions: true } } },
  });
  if (!session || session.expiresAt < new Date() || session.user.status !== 'AKTIV')
    throw new AppError(401, 'UNAUTHORIZED', 'Bitte erneut anmelden.');
  const user = session.user;
  req.user = {
    id: user.id,
    icName: user.icName,
    rank: user.rankId,
    rankName: user.rank.name,
    status: user.status,
    permissions: Array.from(
      new Set([
        ...user.rank.permissions.map((p) => p.permissionName),
        ...user.permissions.map((p) => p.permissionName),
      ]),
    ).filter((permission) => permission !== 'memberInfo.manage' || user.rankId >= 10),
    mustChangePassword: user.mustChangePassword,
    lastLogin: user.lastLogin?.toISOString() ?? null,
  };
  req.sessionId = session.id;
  req.sessionToken = token;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const supplied = req.get('X-CSRF-Token') ?? '';
    const expected = csrfToken(token);
    if (
      !/^[a-f0-9]{64}$/.test(supplied) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
    )
      throw new AppError(403, 'CSRF', 'Bitte die Seite neu laden und erneut versuchen.');
  }
  next();
};
export const passwordChanged: RequestHandler = (req, _res, next) => {
  if (req.user?.mustChangePassword)
    throw new AppError(
      403,
      'PASSWORD_CHANGE_REQUIRED',
      'Bitte zuerst ein neues Passwort festlegen.',
    );
  next();
};
export const checkOrigin: RequestHandler = (req, _res, next) => {
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    req.get('Origin') !== new URL(env.CLIENT_URL).origin
  )
    throw new AppError(403, 'ORIGIN', 'Diese Anfrage ist nicht zulässig.');
  next();
};
