import { Router } from 'express';
import { z } from 'zod';
import { resources, resourceMap } from '../../../shared/resources.js';
import { idSchema } from '../../../shared/validation.js';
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
    res.json({ weeklyAmount: setting?.value ?? '0' });
  },
);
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
      if (resource.group === 'info') demand(req.user!, 'memberInfo.manage');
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
