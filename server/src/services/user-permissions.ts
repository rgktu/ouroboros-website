import { z } from 'zod';
import { db } from '../database/client.js';
import { demand } from '../permissions/access.js';
import {
  permissionNames,
  expandAdditionalPermissions,
  resolvePermissions,
  hasPermission,
  type SessionUser,
} from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';
import { audit } from './audit.js';
import { demandMutableAccount } from './protected-account.js';

const select = {
  id: true,
  icName: true,
  rankId: true,
  isProtected: true,
  rank: { select: { permissions: { select: { permissionName: true } } } },
  permissions: { select: { permissionName: true, allowed: true } },
} as const;
function describe(user: NonNullable<Awaited<ReturnType<typeof find>>>) {
  return {
    id: user.id,
    icName: user.icName,
    rank: user.rankId,
    isProtected: user.isProtected,
    rankPermissions: user.rank.permissions.map((p) => p.permissionName),
    additionalPermissions: user.permissions
      .filter((p) => p.allowed)
      .map((p) => p.permissionName)
      .sort(),
    deniedPermissions: user.permissions
      .filter((p) => !p.allowed)
      .map((p) => p.permissionName)
      .sort(),
  };
}
const find = (id: string) => db.user.findUnique({ where: { id }, select });
export async function getUserPermissions(actor: SessionUser, id: string) {
  demand(actor, 'accounts.manage');
  if (actor.rank < 10)
    throw new AppError(403, 'FORBIDDEN', 'Nur Leadership darf individuelle Rechte verwalten.');
  const user = await find(id);
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Verknüpfter Zugang nicht gefunden.');
  return describe(user);
}
export async function setUserPermissions(actor: SessionUser, id: string, input: unknown) {
  demand(actor, 'accounts.manage');
  if (actor.rank < 10)
    throw new AppError(403, 'FORBIDDEN', 'Nur Leadership darf individuelle Rechte verwalten.');
  if (actor.id === id)
    throw new AppError(
      403,
      'SELF_PERMISSION',
      'Eigene Zusatzrechte können nicht selbst geändert werden.',
    );
  const { permissions, deniedPermissions } = z
    .object({
      permissions: z
        .array(z.enum(permissionNames as [string, ...string[]]))
        .max(permissionNames.length),
      deniedPermissions: z
        .array(z.enum(permissionNames as [string, ...string[]]))
        .max(permissionNames.length)
        .optional(),
    })
    .strict()
    .parse(input);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(812812)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'user:' + id}))`;
    const before = await tx.user.findUnique({ where: { id }, select });
    if (!before) throw new AppError(404, 'NOT_FOUND', 'Verknüpfter Zugang nicht gefunden.');
    demandMutableAccount(before);
    const previous = describe(before).additionalPermissions;
    const previousDenied = describe(before).deniedPermissions;
    const denied = [...new Set(deniedPermissions ?? previousDenied)].sort();
    const desired = expandAdditionalPermissions(permissions).filter((p) => !denied.includes(p));
    const overrides = [
      ...desired.map((permissionName) => ({ permissionName, allowed: true })),
      ...denied.map((permissionName) => ({ permissionName, allowed: false })),
    ];
    const defaults = before.rank.permissions.map((p) => p.permissionName);
    const oldEffective = { permissions: resolvePermissions(defaults, before.permissions) };
    const effective = { permissions: resolvePermissions(defaults, overrides) };
    if (
      permissionNames.some(
        (name) =>
          hasPermission(effective, name) &&
          !hasPermission(oldEffective, name) &&
          !hasPermission(actor, name),
      )
    )
      throw new AppError(
        403,
        'FORBIDDEN',
        'Es können nur Rechte vergeben werden, die du selbst besitzt.',
      );
    if (
      JSON.stringify(previous) === JSON.stringify(desired) &&
      JSON.stringify(previousDenied) === JSON.stringify(denied)
    )
      return describe(before);
    await tx.userPermission.deleteMany({ where: { userId: id } });
    await tx.userPermission.createMany({
      data: overrides.map((override) => ({ userId: id, ...override })),
      skipDuplicates: true,
    });
    await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, actor, {
      action: 'PERMISSIONS_CHANGE',
      area: 'users',
      entityType: 'users',
      entityId: id,
      description: `Individuelle Berechtigungen von ${before.icName} geändert. Rang ${before.rankId} bleibt unverändert.`,
      before: { permissions: previous, deniedPermissions: previousDenied },
      after: { permissions: desired, deniedPermissions: denied },
    });
    return { ...describe(before), additionalPermissions: desired, deniedPermissions: denied };
  });
}
