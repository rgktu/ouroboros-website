import { Prisma } from '@prisma/client';
import { db } from '../database/client.js';
import { AppError } from '../utils/errors.js';

export async function setDuty(userId: string, isOnline: boolean, location: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const member = await tx.member.findFirst({ where: { userId, deletedAt: null, status: 'AKTIV' } });
    if (!member) throw new AppError(403, 'FORBIDDEN', 'Kein aktives Mitglied mit deinem Konto verknüpft.');
    let active = await tx.dutySession.findFirst({ where: { userId, endedAt: null } });
    if (active && active.memberId !== member.id) throw new AppError(409, 'CONFLICT', 'Die laufende Session gehört zu einer anderen Mitgliedsverknüpfung.');
    const now = new Date();
    if (isOnline && !active) active = await tx.dutySession.create({ data: { memberId: member.id, userId, startedAt: now, source: 'MANUAL' } });
    if (!isOnline && active) {
      const endedAt = new Date(Math.max(now.getTime(), active.startedAt.getTime()));
      await tx.dutySession.update({ where: { id: active.id }, data: { endedAt, durationSeconds: Math.floor((endedAt.getTime() - active.startedAt.getTime()) / 1000) } });
    }
    await tx.member.update({ where: { id: member.id }, data: { isOnline, onlineSince: isOnline ? active!.startedAt : null, onlineLocation: isOnline ? location || null : null } });
  });
}

export async function dutyStatistics(memberId: string, period: string, page: number) {
  const member = await db.member.findFirst({ where: { id: memberId, deletedAt: null, status: 'AKTIV' }, select: { id: true } });
  if (!member) throw new AppError(404, 'NOT_FOUND', 'Mitglied nicht gefunden.');
  const asOf = new Date();
  // Stored timestamps are UTC; calendar boundaries follow Europe/Berlin including DST.
  const windows = await db.$queryRaw<{ key: string; start: Date; end: Date; seconds: number; activeFrom: Date | null }[]>(Prisma.sql`
    WITH clock AS (SELECT (${asOf}::timestamptz AT TIME ZONE 'UTC') AS utc, (${asOf}::timestamptz AT TIME ZONE 'Europe/Berlin') AS local),
    bounds AS (
      SELECT key, CASE WHEN key = 'total' THEN TIMESTAMP '1970-01-01' ELSE (localstart AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'UTC' END AS start,
        CASE WHEN key = 'yesterday' THEN (date_trunc('day', local) AT TIME ZONE 'Europe/Berlin') AT TIME ZONE 'UTC' ELSE utc END AS end
      FROM clock CROSS JOIN LATERAL (VALUES
        ('today', date_trunc('day', local)), ('week', date_trunc('week', local)),
        ('month', date_trunc('month', local)), ('total', TIMESTAMP '1970-01-01'),
        ('yesterday', date_trunc('day', local) - INTERVAL '1 day'),
        ('seven', date_trunc('day', local) - INTERVAL '6 days'),
        ('thirty', date_trunc('day', local) - INTERVAL '29 days')
      ) AS periods(key, localstart)
    ) SELECT b.key, b.start, b.end,
      COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM (LEAST(COALESCE(s."endedAt", b.end), b.end) - GREATEST(s."startedAt", b.start)))) ) FILTER (WHERE s.id IS NOT NULL), 0)::double precision AS seconds,
      MIN(GREATEST(s."startedAt", b.start)) FILTER (WHERE s."endedAt" IS NULL AND b.key <> 'yesterday' AND s.id IS NOT NULL) AS "activeFrom"
    FROM bounds b LEFT JOIN "DutySession" s ON s."memberId" = ${memberId}::uuid AND s."startedAt" < b.end AND (s."endedAt" IS NULL OR s."endedAt" > b.start)
    GROUP BY b.key, b.start, b.end
  `);
  const selected = windows.find((item) => item.key === period)!;
  const where = { memberId, startedAt: { lt: selected.end }, OR: [{ endedAt: null }, { endedAt: { gt: selected.start } }] };
  const [items, total] = await Promise.all([
    db.dutySession.findMany({ where, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 20, select: { id: true, startedAt: true, endedAt: true, durationSeconds: true, source: true } }),
    db.dutySession.count({ where }),
  ]);
  return { asOf, windows, items, total, pageSize: 20 };
}
