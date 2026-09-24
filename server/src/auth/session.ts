import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { db } from '../database/client.js';
import { env } from '../config/env.js';
import { resolvePermissions, type SessionUser } from '../../../shared/permissions.js';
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
  // Fetch current account and permissions in one roundtrip, without caching authorization.
  const [session] = await db.$queryRaw<{
    id: string; expiresAt: Date; userId: string; icName: string; rankId: number;
    rankName: string; status: string; mustChangePassword: boolean; lastLogin: Date | null;
    defaults: string[]; overrides: { permissionName: string; allowed: boolean }[];
  }[]>`SELECT s."id", s."expiresAt", u."id" AS "userId", u."icName", u."rankId",
    r."name" AS "rankName", u."status", u."mustChangePassword", u."lastLogin",
    ARRAY(SELECT p."permissionName" FROM "RolePermission" p WHERE p."rankId" = r."id") AS defaults,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('permissionName', p."permissionName", 'allowed', p."allowed"))
      FROM "UserPermission" p WHERE p."userId" = u."id"), '[]'::jsonb) AS overrides
    FROM "Session" s JOIN "User" u ON u."id" = s."userId" JOIN "Rank" r ON r."id" = u."rankId"
    WHERE s."tokenHash" = ${tokenHash(token)}`;
  if (!session || session.expiresAt < new Date() || session.status !== 'AKTIV')
    throw new AppError(401, 'UNAUTHORIZED', 'Bitte erneut anmelden.');
  const user = session;
  req.user = {
    id: user.userId,
    icName: user.icName,
    rank: user.rankId,
    rankName: user.rankName,
    status: user.status,
    permissions: resolvePermissions(user.defaults, user.overrides),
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
