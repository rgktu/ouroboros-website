import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '../database/client.js';
import { audit } from './audit.js';
import { validateWeek } from './records.js';
import type { SessionUser } from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';
import { amountSchema } from '../../../shared/validation.js';
import { demand } from '../permissions/access.js';

export async function createWeek(actor: SessionUser, input: unknown) {
  demand(actor, 'contributions.manage');
  const body = z
    .object({
      week: z.number().int().min(1).max(53),
      year: z.number().int().min(2020).max(2200),
      expected: amountSchema.optional(),
      copyPrevious: z.boolean().default(false),
    })
    .strict()
    .parse(input);
  validateWeek(body.year, body.week);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(999812)`;
    if (await tx.weeklyContribution.count({ where: { week: body.week, year: body.year } }))
      throw new AppError(409, 'WEEK_EXISTS', 'Diese Woche wurde bereits angelegt.');
    const members = await tx.member.findMany({
      where: { deletedAt: null, status: 'AKTIV' },
    });
    let source: { memberId: string; expected: Prisma.Decimal }[] = [];
    if (body.copyPrevious) {
      const jan4 = new Date(Date.UTC(body.year, 0, 4));
      jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (body.week - 2) * 7 + 3);
      const prevYear = jan4.getUTCFullYear();
      const prevWeek = Math.ceil(((jan4.getTime() - Date.UTC(prevYear, 0, 1)) / 86400000 + 1) / 7);
      source = await tx.weeklyContribution.findMany({
        where: { week: prevWeek, year: prevYear, deletedAt: null },
        select: { memberId: true, expected: true },
      });
      if (!source.length)
        throw new AppError(400, 'NO_PREVIOUS', 'Für die Vorwoche sind keine Abgaben vorhanden.');
    }
    const selected = body.copyPrevious
      ? members.filter((m) => source.some((s) => s.memberId === m.id))
      : members;
    if (!selected.length)
      throw new AppError(400, 'NO_MEMBERS', 'Zuerst aktive Mitglieder im Verzeichnis anlegen.');
    const standard =
      body.expected ??
      amountSchema.parse(
        (await tx.setting.findUnique({ where: { key: 'weeklyAmount' } }))?.value ?? '50000',
      );
    for (const member of selected) {
      const expected =
        source.find((s) => s.memberId === member.id)?.expected ?? new Prisma.Decimal(standard);
      const row = await tx.weeklyContribution.create({
        data: {
          name: `${member.name} · KW ${body.week}/${body.year}`,
          memberId: member.id,
          rank: member.rank,
          week: body.week,
          year: body.year,
          expected,
          received: 0,
          status: expected.isZero() ? 'ERHALTEN' : 'OFFEN',
          createdBy: actor.id,
        },
      });
      await audit(tx, actor, {
        action: 'CONTRIBUTION_CREATE',
        area: 'contributions',
        entityType: 'contributions',
        entityId: row.id,
        description: `Wochenabgabe für ${member.name}, KW ${body.week}/${body.year}, angelegt.`,
        after: row,
      });
    }
    return { created: selected.length };
  });
}
