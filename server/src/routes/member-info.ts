import { Router } from 'express';
import { db } from '../database/client.js';
import { requirePermission } from '../permissions/access.js';
import { listQuerySchema } from '../../../shared/validation.js';
import { ranks } from '../../../shared/permissions.js';
import { canUseMessenger } from '../../../shared/chats.js';
import { AppError } from '../utils/errors.js';

export const memberInfoRouter = Router();
memberInfoRouter.get('/members', async (req, res) => {
  if (!canUseMessenger(req.user!))
    throw new AppError(403, 'FORBIDDEN', 'Kein Zugriff auf das Mitgliederverzeichnis.');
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
