import { Prisma, type InventoryItem } from '@prisma/client';
import { db } from '../database/client.js';
import { demand } from '../permissions/access.js';
import { AppError } from '../utils/errors.js';
import { audit } from './audit.js';
import type { SessionUser } from '../../../shared/permissions.js';
import {
  inventoryCreateSchema,
  inventoryDetailsSchema,
  inventoryMovementSchema,
} from '../../../shared/inventory.js';

export function inventoryStatus(item: Pick<InventoryItem, 'quantity' | 'minimumStock'>) {
  return item.quantity.isZero()
    ? 'LEER'
    : item.quantity.lte(item.minimumStock)
      ? 'NIEDRIG'
      : 'AUSREICHEND';
}
export const inventoryResult = (item: InventoryItem) => ({
  ...item,
  status: inventoryStatus(item),
});
export async function findInventory(id: string, tx: Prisma.TransactionClient = db) {
  const item = await tx.inventoryItem.findFirst({ where: { id, deletedAt: null } });
  if (!item) throw new AppError(404, 'NOT_FOUND', 'Lagerartikel nicht gefunden.');
  return item;
}
export async function createInventory(actor: SessionUser, input: unknown) {
  demand(actor, 'inventory.manage');
  const data = inventoryCreateSchema.parse(input);
  return db.$transaction(async (tx) => {
    const item = await tx.inventoryItem.create({
      data: {
        name: data.name,
        category: data.category,
        quantity: data.quantity,
        unit: data.unit,
        minimumStock: data.minimumStock,
        notes: data.notes,
        creator: { connect: { id: actor.id } },
      },
    });
    await tx.inventoryMovement.create({
      data: {
        itemId: item.id,
        before: 0,
        change: item.quantity,
        after: item.quantity,
        userId: actor.id,
        note: data.notes,
      },
    });
    await audit(tx, actor, {
      action: 'INVENTORY_CREATE',
      area: 'inventory',
      entityType: 'inventory',
      entityId: item.id,
      description: `Lagerartikel „${item.name}“ angelegt.`,
      after: item,
    });
    return inventoryResult(item);
  });
}
export async function updateInventory(actor: SessionUser, id: string, input: unknown) {
  demand(actor, 'inventory.manage');
  const data = inventoryDetailsSchema.partial().parse(input);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'inventory:' + id}))`;
    const before = await findInventory(id, tx);
    const after = await tx.inventoryItem.update({ where: { id }, data });
    await audit(tx, actor, {
      action: 'INVENTORY_UPDATE',
      area: 'inventory',
      entityType: 'inventory',
      entityId: id,
      description: `Lagerartikel „${after.name}“ aktualisiert.`,
      before,
      after,
    });
    return inventoryResult(after);
  });
}
export async function moveInventory(actor: SessionUser, id: string, input: unknown) {
  demand(actor, 'inventory.manage');
  const body = inventoryMovementSchema.parse(input);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'inventory:' + id}))`;
    const before = await findInventory(id, tx);
    const change = new Prisma.Decimal(body.amount).mul(body.direction === 'in' ? 1 : -1);
    const quantity = before.quantity.plus(change);
    if (quantity.lt(0))
      throw new AppError(
        400,
        'STOCK',
        `Nicht genügend Bestand. Verfügbar: ${before.quantity.toString()} ${before.unit}.`,
      );
    if (quantity.gt('999999999999.99'))
      throw new AppError(400, 'STOCK', 'Die maximale Bestandsmenge wird überschritten.');
    const after = await tx.inventoryItem.update({ where: { id }, data: { quantity } });
    const movement = await tx.inventoryMovement.create({
      data: {
        itemId: id,
        before: before.quantity,
        change,
        after: quantity,
        userId: actor.id,
        note: body.note,
      },
    });
    await audit(tx, actor, {
      action: 'INVENTORY_MOVEMENT',
      area: 'inventory',
      entityType: 'inventory',
      entityId: id,
      description: `Bestand von „${after.name}“ ${body.direction === 'in' ? 'erhöht' : 'reduziert'}.`,
      before,
      after: { ...after, movement },
    });
    return inventoryResult(after);
  });
}
