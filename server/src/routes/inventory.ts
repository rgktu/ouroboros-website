import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '../database/client.js';
import { requirePermission } from '../permissions/access.js';
import { idSchema } from '../../../shared/validation.js';
import {
  createInventory,
  findInventory,
  inventoryResult,
  moveInventory,
  updateInventory,
} from '../services/inventory.js';

export const inventoryRouter = Router();
inventoryRouter.use(requirePermission('inventory.view'));
inventoryRouter.get('/', async (req, res) => {
  const query = z
    .object({
      path: z.literal('inventory').optional(),
      q: z.string().trim().max(200).default(''),
      category: z.string().max(100).default(''),
      status: z.enum(['', 'low', 'empty']).default(''),
      page: z.coerce.number().int().min(1).default(1),
    })
    .strict()
    .parse(req.query);
  const low: Prisma.InventoryItemWhereInput = {
    quantity: { lte: db.inventoryItem.fields.minimumStock },
  };
  const where: Prisma.InventoryItemWhereInput = {
    deletedAt: null,
    ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(query.status === 'empty' ? { quantity: 0 } : query.status === 'low' ? low : {}),
  };
  const [rows, total, articles, categories, lowCount] = await db.$transaction(
    [
      db.inventoryItem.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * 20,
        take: 20,
      }),
      db.inventoryItem.count({ where }),
      db.inventoryItem.count({ where: { deletedAt: null } }),
      db.inventoryItem.findMany({
        where: { deletedAt: null },
        distinct: ['category'],
        select: { category: true },
        orderBy: { category: 'asc' },
      }),
      db.inventoryItem.count({ where: { deletedAt: null, ...low } }),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  res.json({
    items: rows.map(inventoryResult),
    total,
    page: query.page,
    pageSize: 20,
    categories: categories.map((c) => c.category),
    summary: { articles, categories: categories.length, low: lowCount },
  });
});
inventoryRouter.get('/:id', async (req, res) =>
  res.json(inventoryResult(await findInventory(idSchema.parse(req.params.id)))),
);
inventoryRouter.get('/:id/movements', async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await findInventory(id);
  const { page } = z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      path: z.literal(`inventory/${id}/movements`).optional(),
    })
    .strict()
    .parse(req.query);
  const [items, total] = await db.$transaction([
    db.inventoryMovement.findMany({
      where: { itemId: id },
      include: { user: { select: { icName: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * 20,
      take: 20,
    }),
    db.inventoryMovement.count({ where: { itemId: id } }),
  ]);
  res.json({ items, total, page, pageSize: 20 });
});
inventoryRouter.post('/', requirePermission('inventory.manage'), async (req, res) =>
  res.status(201).json(await createInventory(req.user!, req.body)),
);
inventoryRouter.patch('/:id', requirePermission('inventory.manage'), async (req, res) =>
  res.json(await updateInventory(req.user!, idSchema.parse(req.params.id), req.body)),
);
inventoryRouter.post('/:id/movements', requirePermission('inventory.manage'), async (req, res) =>
  res.status(201).json(await moveInventory(req.user!, idSchema.parse(req.params.id), req.body)),
);
