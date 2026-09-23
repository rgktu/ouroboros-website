import { Router } from 'express';
import { db } from '../database/client.js';
import { requirePermission } from '../permissions/access.js';
import { accountAction, changeAccount, createAccount, publicUser } from '../services/accounts.js';
import { idSchema, listQuerySchema } from '../../../shared/validation.js';
import { getUserPermissions, setUserPermissions } from '../services/user-permissions.js';

export const usersRouter = Router();
usersRouter.get('/:id/permissions', requirePermission('accounts.manage'), async (req, res) => {
  res.json(await getUserPermissions(req.user!, idSchema.parse(req.params.id)));
});
usersRouter.patch('/:id/permissions', requirePermission('accounts.manage'), async (req, res) => {
  res.json(await setUserPermissions(req.user!, idSchema.parse(req.params.id), req.body));
});
usersRouter.get('/', requirePermission('users.view'), async (req, res) => {
  const { page, pageSize, q, status, rank } = listQuerySchema.parse(req.query);
  const where = {
    ...(q ? { icName: { contains: q, mode: 'insensitive' as const } } : {}),
    ...(status ? { status } : {}),
    ...(rank ? { rankId: rank } : {}),
  };
  const [items, total] = await db.$transaction([
    db.user.findMany({
      where,
      select: publicUser,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.user.count({ where }),
  ]);
  res.json({ items, total, page, pageSize });
});
usersRouter.get('/:id', requirePermission('users.view'), async (req, res) => {
  res.json(
    await db.user.findUniqueOrThrow({
      where: { id: idSchema.parse(req.params.id) },
      select: { ...publicUser, permissions: { where: { allowed: true }, select: { permissionName: true } } },
    }),
  );
});
usersRouter.post('/', requirePermission('accounts.manage'), async (req, res) => {
  res.status(201).json(await createAccount(req.user!, req.body));
});
usersRouter.patch('/:id', requirePermission('accounts.manage'), async (req, res) => {
  res.json(await changeAccount(req.user!, idSchema.parse(req.params.id), req.body));
});
for (const action of ['disable', 'enable', 'reset-password', 'revoke-sessions']) {
  usersRouter.post(`/:id/${action}`, requirePermission('accounts.manage'), async (req, res) => {
    res.json(await accountAction(req.user!, idSchema.parse(req.params.id), action));
  });
}
