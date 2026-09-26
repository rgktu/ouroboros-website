import { Router } from 'express';
import { z } from 'zod';
import { resources, resourceMap } from '../../../shared/resources.js';
import { idSchema, amountSchema } from '../../../shared/validation.js';
import { audit } from '../services/audit.js';
import { requirePermission, demand } from '../permissions/access.js';
import {
  archiveRecord,
  decorate,
  findRecord,
  listRecords,
  options,
  repository,
  saveRecord,
  publishedFilter,
} from '../services/records.js';
import { can } from '../permissions/access.js';
import type { Prisma } from '@prisma/client';
import { createWeek } from '../services/contributions.js';
import { db } from '../database/client.js';
import { AppError } from '../utils/errors.js';
import { recordSanctionPayment } from '../services/records.js';
import { factionLogosRouter } from './faction-logos.js';

export const resourcesRouter = Router();
resourcesRouter.get('/sanction-catalog/catalog', requirePermission('sanction-catalog.view'), async (_req, res) => {
  res.json({ items: await db.sanctionCatalogEntry.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }) });
});
resourcesRouter.post('/sanction-catalog/:id/move', requirePermission('sanction-catalog.manage'), async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { direction } = z.object({ direction: z.enum(['up', 'down']) }).strict().parse(req.body);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(999813)`;
    const rows = await tx.sanctionCatalogEntry.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true } });
    const index = rows.findIndex((item) => item.id === id);
    if (index < 0) throw new AppError(404, 'NOT_FOUND', 'Eintrag nicht gefunden.');
    const next = index + (direction === 'up' ? -1 : 1);
    if (next < 0 || next >= rows.length) return;
    const before = rows.map((item) => item.id);
    [rows[index], rows[next]] = [rows[next], rows[index]];
    const ids = rows.map((item) => item.id);
    await tx.$executeRaw`UPDATE "SanctionCatalogEntry" c SET "sortOrder" = o.n::integer, "updatedAt" = NOW() FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS o(id, n) WHERE c.id = o.id`;
    await audit(tx, req.user!, { action: 'CATALOG_REORDER', area: 'sanction-catalog', entityType: 'sanction-catalog', entityId: id, description: 'Reihenfolge im Sanktionskatalog geändert.', before, after: ids });
  });
  res.json({ ok: true });
});
resourcesRouter.use('/factions/:id/logo', factionLogosRouter);
resourcesRouter.get('/options/:target', async (req, res) => {
  const { q, page } = z
    .object({
      path: z.literal(`options/${req.params.target}`).optional(),
      q: z.string().max(100).default(''),
      page: z.coerce.number().int().min(1).default(1),
    })
    .strict()
    .parse(req.query);
  res.json(await options(String(req.params.target), q, req.user!, page));
});
resourcesRouter.post(
  '/contributions/new-week',
  requirePermission('contributions.manage'),
  async (req, res) => {
    res.status(201).json(await createWeek(req.user!, req.body));
  },
);
resourcesRouter.get(
  '/contributions/defaults',
  requirePermission('contributions.view'),
  async (_req, res) => {
    const setting = await db.setting.findUnique({ where: { key: 'weeklyAmount' } });
    res.json({ weeklyAmount: setting?.value ?? '50000' });
  },
);
resourcesRouter.patch('/contributions/defaults', requirePermission('contributions.manage'), async (req, res) => {
  const { weeklyAmount } = z.object({ weeklyAmount: amountSchema }).strict().parse(req.body);
  const result = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(999812)`;
    const before = await tx.setting.findUnique({ where: { key: 'weeklyAmount' } });
    const after = await tx.setting.upsert({ where: { key: 'weeklyAmount' }, create: { key: 'weeklyAmount', value: String(weeklyAmount) }, update: { value: String(weeklyAmount) } });
    await audit(tx, req.user!, { action: 'CONTRIBUTION_DEFAULT_UPDATE', area: 'contributions', entityType: 'settings', entityId: 'weeklyAmount', description: 'Standard-Wochenabgabe geändert.', before, after });
    return { weeklyAmount: after.value };
  });
  res.json(result);
});
resourcesRouter.post('/contributions/:id/payment', requirePermission('contributions.manage'), async (req, res) => {
  const input = z.object({ amount: amountSchema.optional(), complete: z.boolean().default(false), note: z.string().trim().max(2000).optional() }).strict().refine((body) => body.complete || (body.amount !== undefined && body.amount > 0), 'Bitte einen Zahlungsbetrag eingeben.').parse(req.body);
  res.json(await saveRecord(resourceMap.contributions, {}, req.user!, idSchema.parse(req.params.id), input.complete, input));
});
resourcesRouter.post(
  '/sanctions/:id/receive',
  requirePermission('sanctions.manage'),
  async (req, res) => {
    res.json(
      await saveRecord(
        resourceMap.sanctions,
        { status: 'BEZAHLT' },
        req.user!,
        idSchema.parse(req.params.id),
      ),
    );
  },
);
resourcesRouter.post(
  '/sanctions/:id/payment',
  requirePermission('sanctions.manage'),
  async (req, res) => {
    res.json(await recordSanctionPayment(idSchema.parse(req.params.id), req.body, req.user!));
  },
);
resourcesRouter.post(
  '/contributions/:id/receive',
  requirePermission('contributions.manage'),
  async (req, res) => {
    const id = idSchema.parse(req.params.id);
    res.json(await saveRecord(resourceMap.contributions, {}, req.user!, id, true));
  },
);
for (const resource of resources) {
  if (resource.key === 'inventory') continue; // Stock mutations only go through the atomic inventory service.
  resourcesRouter.use(`/${resource.key}/:id`, async (req, _res, next) => {
    if (req.method === 'GET' && Object.keys(publishedFilter(resource, req.user!)).length) {
      const record = await findRecord(resource, idSchema.parse(req.params.id));
      if (record.status !== 'AKTIV')
        throw new AppError(404, 'NOT_FOUND', 'Dieser Eintrag ist nicht verfügbar.');
    }
    next();
  });
  resourcesRouter.get(
    `/${resource.key}`,
    requirePermission(`${resource.key}.view`),
    async (req, res) => {
      res.json(await listRecords(resource, req.query, req.user!));
    },
  );
  resourcesRouter.get(
    `/${resource.key}/:id`,
    requirePermission(`${resource.key}.view`),
    async (req, res) => {
      res.json(
        (
          await decorate(
            resource,
            [await findRecord(resource, idSchema.parse(req.params.id))],
            req.user!,
          )
        )[0],
      );
    },
  );
  resourcesRouter.get(
    `/${resource.key}/:id/history`,
    requirePermission(`${resource.key}.view`),
    async (req, res) => {
      const id = idSchema.parse(req.params.id);
      if (resource.group === 'info') demand(req.user!, `${resource.key}.manage`);
      await findRecord(resource, id);
      const { page } = z
        .object({
          // Vercel's /api/:path* rewrite adds this routing parameter to the query.
          path: z.literal(`${resource.key}/${id}/history`).optional(),
          page: z.coerce.number().int().min(1).default(1),
        })
        .strict()
        .parse(req.query);
      // Entity histories expose descriptions only. Raw before/after snapshots require audit.view.
      const scopes: Prisma.AuditLogWhereInput[] = [{ entityType: resource.key, entityId: id }];
      if (resource.key === 'factions') {
        for (const child of resources.filter(
          (r) => r.fields.some((f) => f.key === 'factionId') && can(req.user!, `${r.key}.view`),
        )) {
          const records = await repository(child).findMany({
            where: { factionId: id },
            select: { id: true },
          });
          scopes.push({ entityType: child.key, entityId: { in: records.map((row) => row.id) } });
        }
      }
      const where = { OR: scopes };
      const [items, total] = await db.$transaction([
        db.auditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * 20,
          take: 20,
          select: {
            id: true,
            description: true,
            actorName: true,
            actorRank: true,
            createdAt: true,
            action: true,
          },
        }),
        db.auditLog.count({ where }),
      ]);
      res.json({ items, total, page, pageSize: 20 });
    },
  );
  resourcesRouter.post(
    `/${resource.key}`,
    requirePermission(`${resource.key}.manage`),
    async (req, res) => {
      demand(req.user!, `${resource.key}.view`);
      const row = await saveRecord(resource, req.body, req.user!);
      res.status(201).json((await decorate(resource, [row], req.user!))[0]);
    },
  );
  resourcesRouter.patch(
    `/${resource.key}/:id`,
    requirePermission(`${resource.key}.manage`),
    async (req, res) => {
      const row = await saveRecord(resource, req.body, req.user!, idSchema.parse(req.params.id));
      res.json((await decorate(resource, [row], req.user!))[0]);
    },
  );
  resourcesRouter.delete(
    `/${resource.key}/:id`,
    requirePermission(`${resource.key}.manage`),
    async (req, res) => {
      res.json(await archiveRecord(resource, idSchema.parse(req.params.id), req.user!));
    },
  );
}
