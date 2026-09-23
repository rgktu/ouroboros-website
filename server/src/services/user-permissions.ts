import { z } from 'zod';
import { db } from '../database/client.js';
import { demand } from '../permissions/access.js';
import {
  permissionNames,
  expandAdditionalPermissions,
  type SessionUser,
} from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';
import { audit } from './audit.js';

const select = {
  id: true,
  icName: true,
  rankId: true,
  rank: { select: { permissions: { select: { permissionName: true } } } },
  permissions: { select: { permissionName: true } },
} as const;
function describe(user: NonNullable<Awaited<ReturnType<typeof find>>>) {
  return {
    id: user.id,
    icName: user.icName,
    rank: user.rankId,
    rankPermissions: user.rank.permissions.map((p) => p.permissionName),
    additionalPermissions: user.permissions.map((p) => p.permissionName),
  };
}
const find = (id: string) => db.user.findUnique({ where: { id }, select });
export async function getUserPermissions(actor: SessionUser, id: string) {
  demand(actor, 'accounts.manage');
  const user = await find(id);
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Verknüpfter Zugang nicht gefunden.');
  return describe(user);
}
export async function setUserPermissions(actor: SessionUser, id: string, input: unknown) {
  demand(actor, 'accounts.manage');
  if (actor.id === id)
    throw new AppError(
      403,
      'SELF_PERMISSION',
      'Eigene Zusatzrechte können nicht selbst geändert werden.',
    );
  const { permissions } = z
    .object({
      permissions: z
        .array(z.enum(permissionNames as [string, ...string[]]))
        .max(permissionNames.length),
    })
    .strict()
    .parse(input);
  const desired = expandAdditionalPermissions(permissions);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(812812)`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'user:' + id}))`;
    const before = await tx.user.findUnique({ where: { id }, select });
    if (!before) throw new AppError(404, 'NOT_FOUND', 'Verknüpfter Zugang nicht gefunden.');
    const previous = before.permissions.map((p) => p.permissionName).sort();
    if (desired.some((name) => !previous.includes(name) && !actor.permissions.includes(name)))
      throw new AppError(
        403,
        'FORBIDDEN',
        'Es können nur Rechte vergeben werden, die du selbst besitzt.',
      );
    if (JSON.stringify(previous) === JSON.stringify(desired)) return describe(before);
    await tx.userPermission.deleteMany({ where: { userId: id } });
    await tx.userPermission.createMany({
      data: desired.map((permissionName) => ({ userId: id, permissionName })),
      skipDuplicates: true,
    });
    await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, actor, {
      action: 'PERMISSIONS_CHANGE',
      area: 'users',
      entityType: 'users',
      entityId: id,
      description: `Individuelle Berechtigungen von ${before.icName} geändert. Rang ${before.rankId} bleibt unverändert.`,
      before: { permissions: previous },
      after: { permissions: desired },
    });
    return { ...describe(before), additionalPermissions: desired };
  });
}
