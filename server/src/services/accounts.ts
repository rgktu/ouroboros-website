import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { db } from '../database/client.js';
import { hashPassword, initialPassword, normalizeName } from '../auth/password.js';
import { nameSchema, passwordSchema } from '../../../shared/validation.js';
import { delegablePermissions, expandAdditionalPermissions, type SessionUser } from '../../../shared/permissions.js';
import { audit } from './audit.js';
import { AppError } from '../utils/errors.js';
import { can } from '../permissions/access.js';
import { demandMutableAccount } from './protected-account.js';

export const publicUser = {
  id: true,
  icName: true,
  rankId: true,
  status: true,
  mustChangePassword: true,
  isProtected: true,
  createdAt: true,
  updatedAt: true,
  lastLogin: true,
  note: true,
  createdBy: true,
} satisfies Prisma.UserSelect;
export const createAccountSchema = z
  .object({
    icName: nameSchema,
    rank: z.number().int().min(1).max(12),
    password: passwordSchema.optional(),
    note: z.string().max(20000).optional(),
  })
  .strict();

export async function createAccount(actor: SessionUser, input: unknown) {
  const body = createAccountSchema.parse(input);
  if (actor.rank < 10 || body.rank > actor.rank) throw new AppError(403, 'FORBIDDEN', 'Nur Leadership darf Konten bis zum eigenen Rang anlegen.');
  const password = body.password ?? initialPassword();
  const passwordHash = await hashPassword(password);
  const user = await db.$transaction(async (tx) => {
    const result = await tx.user.create({
      data: {
        icName: body.icName,
        normalizedName: normalizeName(body.icName),
        rankId: body.rank,
        passwordHash,
        note: body.note,
        createdBy: actor.id,
      },
      select: publicUser,
    });
    await audit(tx, actor, {
      action: 'ACCOUNT_CREATE',
      area: 'users',
      entityType: 'users',
      entityId: result.id,
      description: `Zugang für ${result.icName} mit Rang ${result.rankId} erstellt.`,
      after: result,
    });
    return result;
  });
  return { user, initialPassword: password };
}

export async function changeAccount(actor: SessionUser, id: string, input: unknown) {
  const body = z
    .object({
      icName: nameSchema.optional(),
      rank: z.number().int().min(1).max(12).optional(),
      note: z.string().max(20000).nullable().optional(),
      permissions: z
        .array(z.enum(delegablePermissions as [string, ...string[]]))
        .max(100)
        .optional(),
    })
    .strict()
    .parse(input);
  if ((body.permissions !== undefined || body.rank !== undefined) && actor.rank < 10)
    throw new AppError(403, 'FORBIDDEN', 'Nur Leadership darf Rechte oder Ränge verändern.');
  if (body.rank !== undefined && body.rank > actor.rank)
    throw new AppError(403, 'FORBIDDEN', 'Es kann höchstens der eigene Rang vergeben werden.');
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(812812)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'user:' + id}))`;
    const before = await tx.user.findUniqueOrThrow({ where: { id }, select: publicUser });
    demandMutableAccount(before);
    const previousPermissions = await tx.userPermission.findMany({ where: { userId: id } });
    const permissions = body.permissions === undefined ? undefined : expandAdditionalPermissions([
      ...previousPermissions.filter((p) => p.allowed).map((p) => p.permissionName).filter((name) => !delegablePermissions.includes(name)),
      ...body.permissions,
    ]);
    if (permissions?.some((name) => !previousPermissions.some((p) => p.allowed && p.permissionName === name) && !can(actor, name)))
      throw new AppError(403, 'FORBIDDEN', 'Es können nur eigene Rechte weitergegeben werden.');
    if (id === actor.id && ((body.rank !== undefined && body.rank > before.rankId) || (permissions !== undefined && JSON.stringify(permissions) !== JSON.stringify(previousPermissions.map((p) => p.permissionName).sort()))))
      throw new AppError(403, 'SELF_PERMISSION', 'Eigene Rechte oder der eigene Rang dürfen nicht selbst erhöht werden.');
    if (
      before.rankId >= 10 &&
      body.rank !== undefined &&
      body.rank < 10 &&
      before.status === 'AKTIV'
    )
      await protectLastLeader(tx);
    const after = await tx.user.update({
      where: { id },
      data: {
        ...(body.icName ? { icName: body.icName, normalizedName: normalizeName(body.icName) } : {}),
        rankId: body.rank,
        note: body.note,
      },
      select: publicUser,
    });
    if (permissions !== undefined) {
      await tx.userPermission.deleteMany({ where: { userId: id, allowed: true } });
      await tx.userPermission.createMany({
        data: permissions.map((permissionName) => ({ userId: id, permissionName })),
        skipDuplicates: true,
      });
    }
    if (body.rank !== undefined || body.permissions !== undefined)
      await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, actor, {
      action:
        body.rank !== undefined && body.rank !== before.rankId ? 'RANK_CHANGE' : 'ACCOUNT_UPDATE',
      area: 'users',
      entityType: 'users',
      entityId: id,
      description: `Zugang von ${after.icName} aktualisiert.`,
      before: { ...before, permissions: previousPermissions },
      after: { ...after, permissions },
    });
    return after;
  });
}
async function protectLastLeader(tx: Prisma.TransactionClient) {
  if ((await tx.user.count({ where: { rankId: { gte: 10 }, status: 'AKTIV' } })) <= 1)
    throw new AppError(
      409,
      'LAST_LEADER',
      'Mindestens ein aktiver Leadership-Zugang muss bestehen bleiben.',
    );
}
export async function accountAction(actor: SessionUser, id: string, action: string) {
  if (actor.rank < 10) throw new AppError(403, 'FORBIDDEN', 'Nur Leadership darf Benutzerkonten verwalten.');
  const password = action === 'reset-password' ? initialPassword() : undefined;
  const passwordHash = password ? await hashPassword(password) : undefined;
  const user = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(812812)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'user:' + id}))`;
    const before = await tx.user.findUniqueOrThrow({ where: { id }, select: publicUser });
    demandMutableAccount(before);
    if (action === 'disable' && before.rankId >= 10 && before.status === 'AKTIV')
      await protectLastLeader(tx);
    const after = await tx.user.update({
      where: { id },
      data:
        action === 'disable'
          ? { status: 'INAKTIV' }
          : action === 'enable'
            ? { status: 'AKTIV' }
            : passwordHash
              ? { passwordHash, mustChangePassword: true }
              : {},
      select: publicUser,
    });
    if (action !== 'enable') await tx.session.deleteMany({ where: { userId: id } });
    const events: Record<string, string> = {
      disable: 'ACCOUNT_DISABLE',
      enable: 'ACCOUNT_ENABLE',
      'reset-password': 'PASSWORD_RESET',
      'revoke-sessions': 'SESSIONS_REVOKED',
    };
    const labels: Record<string, string> = {
      disable: 'deaktiviert',
      enable: 'reaktiviert',
      'reset-password': 'mit neuem Initialpasswort versehen',
      'revoke-sessions': 'abgemeldet',
    };
    await audit(tx, actor, {
      action: events[action],
      area: 'users',
      entityType: 'users',
      entityId: id,
      description: `Zugang von ${after.icName} ${labels[action]}.`,
      before,
      after,
    });
    return after;
  });
  return { user, ...(password ? { initialPassword: password } : {}) };
}
