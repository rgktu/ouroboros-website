import { Prisma } from '@prisma/client';
import type { SessionUser } from '../../../shared/permissions.js';

const hidden = new Set([
  'password',
  'passwordHash',
  'initialPassword',
  'tokenHash',
  'csrfToken',
  'normalizedName',
]);
export function redact(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(value, (key, v: unknown) => (hidden.has(key) ? undefined : v)),
  ) as Prisma.InputJsonValue;
}
export async function audit(
  tx: Prisma.TransactionClient,
  actor: Pick<SessionUser, 'id' | 'icName' | 'rank'> | null,
  event: {
    action: string;
    area: string;
    entityType: string;
    entityId: string;
    description: string;
    before?: unknown;
    after?: unknown;
  },
) {
  return tx.auditLog.create({
    data: {
      userId: actor?.id,
      actorName: actor?.icName ?? 'System',
      actorRank: actor?.rank ?? 0,
      action: event.action,
      area: event.area,
      entityType: event.entityType,
      entityId: event.entityId,
      description: event.description,
      ...(event.before !== undefined ? { beforeData: redact(event.before) } : {}),
      ...(event.after !== undefined ? { afterData: redact(event.after) } : {}),
    },
  });
}
