import { Router } from 'express';
import { db } from '../database/client.js';
import { requirePermission } from '../permissions/access.js';
import { listQuerySchema } from '../../../shared/validation.js';

export const memberInfoRouter = Router();
memberInfoRouter.get('/sanctions', requirePermission('memberInfo.view'), async (req, res) => {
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
      orderBy: [{ category: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.sanctionCatalogEntry.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});
