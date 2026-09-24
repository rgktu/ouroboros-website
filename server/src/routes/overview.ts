import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '../database/client.js';
import { can, demand, requirePermission } from '../permissions/access.js';
import { resources } from '../../../shared/resources.js';
import { repository } from '../services/records.js';
import { audit } from '../services/audit.js';
import { amountSchema } from '../../../shared/validation.js';

export const overviewRouter = Router();
overviewRouter.get('/dashboard', async (req, res) => {
  const user = req.user!;
  const area = z.enum(['warden', 'money', 'leadership']).optional().parse(req.query.area);
  demand(user, `${area ?? 'home'}.view`);
  const visible = resources.filter(
    (r) => r.group !== 'info' && (!area || r.group === area) && can(user, `${r.key}.view`),
  );
  // Table identifiers come exclusively from the fixed, permission-filtered resource catalogue.
  const counted = visible.length ? await db.$queryRaw<{ key: string; count: number }[]>(Prisma.join(
    visible.map(resource => Prisma.sql`SELECT ${resource.key}::text AS key, count(*)::int AS count
      FROM ${Prisma.raw(`"${resource.model}"`)} WHERE "deletedAt" IS NULL
      ${resource.key.endsWith('tasks') ? Prisma.sql`AND "status" <> 'ERLEDIGT'` : resource.key === 'routes' ? Prisma.sql`AND "status" = 'AKTIV'` : Prisma.empty}`),
    ' UNION ALL ',
  )) : [];
  const counts = Object.fromEntries(counted.map(row => [row.key, row.count]));
  let financial;
  if ((!area || area === 'money') && can(user, 'contributions.view')) {
    const sums = await db.weeklyContribution.aggregate({
      where: { deletedAt: null, status: { not: 'BEFREIT' } },
      _sum: { expected: true, received: true },
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const receivedToday = await db.contributionPayment.aggregate({
      where: { createdAt: { gte: today } },
      _sum: { amount: true },
    });
    financial = {
      expected: sums._sum.expected?.toString() ?? '0',
      received: sums._sum.received?.toString() ?? '0',
      outstanding: (sums._sum.expected ?? new Prisma.Decimal(0))
        .minus(sums._sum.received ?? 0)
        .toString(),
      receivedToday: receivedToday._sum.amount?.toString() ?? '0',
      open: await db.weeklyContribution.count({
        where: { deletedAt: null, status: { in: ['OFFEN', 'TEILWEISE'] } },
      }),
      completed: await db.weeklyContribution.count({
        where: { deletedAt: null, status: 'ERHALTEN' },
      }),
    };
  }
  let sanctions;
  if ((!area || area === 'money') && can(user, 'sanctions.view'))
    sanctions = {
      open: await db.sanction.count({ where: { deletedAt: null, status: 'OFFEN' } }),
      overdue: await db.sanction.count({
        where: { deletedAt: null, status: 'OFFEN', dueAt: { lt: new Date() } },
      }),
    };
  const areas = visible.map((r) => r.key);
  const activities = await db.auditLog.findMany({
    where: area
      ? { area: { in: areas } }
      : can(user, 'audit.view')
        ? {}
        : { OR: [{ area: { in: areas } }, { userId: user.id, area: 'accounts' }] },
    orderBy: { createdAt: 'desc' },
    take: 8,
    select: {
      id: true,
      actorName: true,
      actorRank: true,
      description: true,
      createdAt: true,
      area: true,
    },
  });
  const tasks = [];
  for (const resource of visible.filter(
    (r) => r.key.endsWith('tasks') && can(user, `${r.key}.view`),
  )) {
    const rows = await repository(resource).findMany({
      where: { deletedAt: null, status: { not: 'ERLEDIGT' } },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
      take: 5,
    });
    tasks.push(
      ...rows.map((r) => ({
        id: r.id,
        name: r.name,
        priority: r.priority,
        dueAt: r.dueAt,
        status: r.status,
        area: resource.key,
      })),
    );
  }
  const missing = can(user, 'routes.view')
    ? await db.route.count({
        where: { deletedAt: null, OR: [{ description: null }, { description: '' }] },
      })
    : undefined;
  const warden = {
    ...(can(user, 'agreements.view')
      ? {
          openAgreements: await db.agreement.count({ where: { deletedAt: null, status: 'OFFEN' } }),
        }
      : {}),
    ...(can(user, 'families.view')
      ? {
          routeFamilies: await db.family.count({
            where: { deletedAt: null, routeId: { not: null } },
          }),
        }
      : {}),
    ...(can(user, 'civilians.view')
      ? {
          routeCivilians: await db.civilian.count({
            where: { deletedAt: null, routeId: { not: null } },
          }),
        }
      : {}),
  };
  const notice = area
    ? ''
    : ((await db.setting.findUnique({ where: { key: 'notice' } }))?.value ?? '');
  const recentRoutes =
    area && can(user, 'routes.view')
      ? await db.route.findMany({
          where: { deletedAt: null },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: { id: true, name: true, updatedAt: true },
        })
      : [];
  res.json({
    counts,
    financial,
    sanctions,
    activities,
    tasks,
    missing,
    notice,
    warden,
    recentRoutes,
  });
});
overviewRouter.get('/search', requirePermission('search.view'), async (req, res) => {
  const { q } = z
    .object({ q: z.string().trim().min(2).max(100) })
    .strict()
    .parse(req.query);
  const results = [];
  for (const resource of resources.filter(
    (r) => r.group !== 'info' && can(req.user!, `${r.key}.view`),
  )) {
    const isFactionMember = resource.key === 'faction-members';
    const fields = resource.fields
      .filter((f) => ['text', 'textarea', 'phone'].includes(f.kind))
      .map((f) => f.key);
    const searchableFields = [...new Set(isFactionMember ? fields : ['name', ...fields])];
    const items = await repository(resource).findMany({
      where: {
        deletedAt: null,
        OR: searchableFields.map((key) => ({
          [key]: { contains: q, mode: 'insensitive' },
        })),
      },
      select: isFactionMember
        ? { id: true, firstName: true, lastName: true }
        : { id: true, name: true },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    });
    results.push(
      ...items.map((item: any) => ({
        id: item.id,
        name: isFactionMember
          ? `${item.firstName ?? ''} ${item.lastName ?? ''}`.trim()
          : item.name,
        area: resource.key,
      })),
    );
  }
  res.json(results);
});
overviewRouter.get('/audit-logs', requirePermission('audit.view'), async (req, res) => {
  const query = z
    .object({
      // Vercel's /api/:path* rewrite adds this routing parameter to the query.
      path: z.literal('audit-logs').optional(),
      page: z.coerce.number().int().min(1).default(1),
      q: z.string().max(200).optional(),
      area: z.string().max(60).optional(),
      action: z.string().max(80).optional(),
      actor: z.string().max(100).optional(),
      rank: z.coerce.number().int().min(1).max(12).optional(),
      entityId: z.string().max(100).optional(),
      from: z.string().date().optional(),
      to: z.string().date().optional(),
    })
    .strict()
    .parse(req.query);
  const where: Prisma.AuditLogWhereInput = {
    ...(query.q ? { description: { contains: query.q, mode: 'insensitive' } } : {}),
    ...(query.area ? { area: query.area } : {}),
    ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
    ...(query.actor ? { actorName: { contains: query.actor, mode: 'insensitive' } } : {}),
    ...(query.rank ? { actorRank: query.rank } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lt: new Date(new Date(query.to).getTime() + 86400000) } : {}),
          },
        }
      : {}),
  };
  const [items, total] = await db.$transaction([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * 30,
      take: 30,
    }),
    db.auditLog.count({ where }),
  ]);
  res.json({ items, total, page: query.page, pageSize: 30 });
});
overviewRouter.get('/settings', requirePermission('settings.view'), async (_req, res) => {
  res.json(Object.fromEntries((await db.setting.findMany()).map((s) => [s.key, s.value])));
});
overviewRouter.patch('/settings', requirePermission('settings.manage'), async (req, res) => {
  const input = z
    .object({ weeklyAmount: amountSchema, notice: z.string().max(2000) })
    .strict()
    .parse(req.body);
  await db.$transaction(async (tx) => {
    const before = await tx.setting.findMany();
    for (const [key, value] of Object.entries(input))
      await tx.setting.upsert({
        where: { key },
        create: { key, value: String(value) },
        update: { value: String(value) },
      });
    await audit(tx, req.user!, {
      action: 'SETTINGS_UPDATE',
      area: 'settings',
      entityType: 'settings',
      entityId: 'global',
      description: 'Einstellungen aktualisiert.',
      before,
      after: input,
    });
  });
  res.json(input);
});
