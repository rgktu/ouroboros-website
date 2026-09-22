import type { RequestHandler } from 'express';
import { hasPermission, type SessionUser } from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';

export function can(user: SessionUser, permission: string) {
  return hasPermission(user, permission);
}
export function demand(user: SessionUser, permission: string) {
  if (!can(user, permission))
    throw new AppError(403, 'FORBIDDEN', 'Keine Berechtigung für diesen Bereich.');
}
export const requirePermission =
  (permission: string): RequestHandler =>
  (req, _res, next) => {
    demand(req.user!, permission);
    next();
  };
