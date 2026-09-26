import { Router } from 'express';
import { db } from '../database/client.js';
import { requirePermission } from '../permissions/access.js';
import { idSchema, listQuerySchema } from '../../../shared/validation.js';
import { ranks } from '../../../shared/permissions.js';
import { AppError } from '../utils/errors.js';
import { storage } from '../services/storage.js';
import { mediaNotModified } from '../services/media-cache.js';
import { z } from 'zod';
import { dutyStatistics, setDuty } from '../services/duty.js';

export const memberInfoRouter = Router();
const personalSanctionSelect = {
  id: true, name: true, reason: true, description: true, amount: true, received: true,
  createdAt: true, dueAt: true, status: true, notes: true,
  catalog: { select: { name: true, measure: true } },
} as const;
const personalSanctionWhere = (userId: string) => ({ deletedAt: null, member: { userId, deletedAt: null } });
memberInfoRouter.get('/my-sanctions/count', requirePermission('info-my-sanctions.view'), async (req, res) => {
  const items = await db.sanction.findMany({ where: personalSanctionWhere(req.user!.id), select: { id: true, status: true } });
  res.json({ count: items.filter((item) => item.status === 'OFFEN').length, ids: items.map((item) => item.id) });
});
memberInfoRouter.get('/online', requirePermission('memberInfo.view'), async (req, res) => {
  const items = await db.member.findMany({
    where: { deletedAt: null, status: 'AKTIV' },
    select: { id: true, name: true, rank: true, userId: true, isOnline: true, onlineSince: true, onlineLocation: true },
    orderBy: [{ rank: 'desc' }, { name: 'asc' }],
  });
  res.json({ items: items.map(({ userId, ...item }) => ({ ...item, self: userId === req.user!.id, rankName: ranks[item.rank - 1] ?? '' })) });
});
memberInfoRouter.patch('/online', requirePermission('memberInfo.view'), async (req, res) => {
  const data = z.object({ isOnline: z.boolean(), onlineLocation: z.string().trim().max(120).default('') }).strict().parse(req.body);
  await setDuty(req.user!.id, data.isOnline, data.onlineLocation);
  res.json({ ok: true });
});
memberInfoRouter.get('/online/:id/sessions', requirePermission('memberInfo.view'), async (req, res) => {
  const { period, page } = z.object({ period: z.enum(['today', 'week', 'month', 'total', 'yesterday', 'seven', 'thirty']).default('today'), page: z.coerce.number().int().min(1).default(1), path: z.string().optional() }).strict().parse(req.query);
  res.json(await dutyStatistics(idSchema.parse(req.params.id), period, page));
});
memberInfoRouter.get('/my-sanctions', requirePermission('info-my-sanctions.view'), async (req, res) => {
  const { page } = z.object({ page: z.coerce.number().int().min(1).default(1), path: z.literal('member-info/my-sanctions').optional() }).strict().parse(req.query);
  const where = personalSanctionWhere(req.user!.id);
  const [items, total] = await db.$transaction([
    db.sanction.findMany({ where, select: personalSanctionSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 20 }),
    db.sanction.count({ where }),
  ]);
  res.json({ items, total, page, pageSize: 20 });
});
memberInfoRouter.get('/my-sanctions/:id', requirePermission('info-my-sanctions.view'), async (req, res) => {
  const item = await db.sanction.findFirst({ where: { ...personalSanctionWhere(req.user!.id), id: idSchema.parse(req.params.id) }, select: personalSanctionSelect });
  if (!item) throw new AppError(404, 'NOT_FOUND', 'Sanktion nicht gefunden.');
  res.json(item);
});
memberInfoRouter.get('/members', requirePermission('info-members.view'), async (req, res) => {
  const { page, pageSize, q } = listQuerySchema.parse(req.query);
  const where = {
    deletedAt: null,
    ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
  };
  const [rows, total] = await db.$transaction([
    db.member.findMany({
      where,
      select: {
        id: true,
        name: true,
        rank: true,
        status: true,
        joinedAt: true,
        user: { select: { id: true, status: true } },
      },
      orderBy: [{ rank: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.member.count({ where }),
  ]);
  res.json({
    items: rows.map(({ user, ...member }) => ({
      ...member,
      rankName: ranks[member.rank - 1] ?? '',
      canMessage: user?.status === 'AKTIV' && user.id !== req.user!.id,
      accessLabel: !user
        ? 'Kein Konto verknüpft'
        : user.id === req.user!.id
          ? 'Du'
          : user.status === 'AKTIV'
            ? 'Verfügbar'
            : 'Zugang deaktiviert',
    })),
    total,
    page,
    pageSize,
  });
});
memberInfoRouter.get('/sanctions/catalog', requirePermission('info-sanctions.view'), async (_req, res) => {
  res.json({ items: await db.sanctionCatalogEntry.findMany({ where: { deletedAt: null, status: 'AKTIV' }, select: { id: true, name: true, category: true, amount: true, measure: true, description: true, sortOrder: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }) });
});
memberInfoRouter.get('/sanctions', requirePermission('info-sanctions.view'), async (req, res) => {
  const { page, pageSize, q } = listQuerySchema.parse(req.query);
  const where = {
    deletedAt: null,
    status: 'AKTIV',
    ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
  };
  const [items, total] = await db.$transaction([
    db.sanctionCatalogEntry.findMany({
      where,
      select: {
        id: true,
        name: true,
        category: true,
        description: true,
        amount: true,
        measure: true,
        severity: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.sanctionCatalogEntry.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});
// Same Route records, independent read permission. No administration or audit data.
const routeSelect = {
  id: true,
  name: true,
  location: true,
  owner: true,
  status: true,
  description: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} as const;
const routeImageFilter = {
  entityType: 'routes',
  deletedAt: null,
  mimeType: { startsWith: 'image/' },
};
async function routeImages(ids: string[]) {
  return db.attachment.findMany({
    where: { ...routeImageFilter, entityId: { in: ids } },
    select: { id: true, entityId: true, originalName: true, mimeType: true, size: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}
memberInfoRouter.get('/routes', requirePermission('info-routes.view'), async (req, res) => {
  const { page, pageSize, q } = listQuerySchema.parse(req.query);
  const where = {
    deletedAt: null,
    ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
  };
  const [items, total] = await db.$transaction([
    db.route.findMany({
      where,
      select: routeSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.route.count({ where }),
  ]);
  const images = await routeImages(items.map((route) => route.id));
  res.json({
    items: items.map((route) => ({
      ...route,
      images: images.filter((image) => image.entityId === route.id),
    })),
    total,
    page,
    pageSize,
  });
});
memberInfoRouter.get('/routes/:id', requirePermission('info-routes.view'), async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const route = await db.route.findFirst({ where: { id, deletedAt: null }, select: routeSelect });
  if (!route) throw new AppError(404, 'NOT_FOUND', 'Route nicht gefunden.');
  res.json({ ...route, images: await routeImages([id]) });
});
memberInfoRouter.get(
  '/routes/:id/images/:imageId/file',
  requirePermission('info-routes.view'),
  async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const imageId = idSchema.parse(req.params.imageId);
    if (!(await db.route.findFirst({ where: { id, deletedAt: null }, select: { id: true } })))
      throw new AppError(404, 'NOT_FOUND', 'Route nicht gefunden.');
    const image = await db.attachment.findFirst({
      where: { ...routeImageFilter, id: imageId, entityId: id },
    });
    if (!image) throw new AppError(404, 'NOT_FOUND', 'Routenbild nicht gefunden.');
    res.setHeader('Content-Type', image.mimeType);
    if (mediaNotModified(req, res, image.id)) return;
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(image.originalName)}`,
    );
    res.send(await storage.get(image.filename));
  },
);
