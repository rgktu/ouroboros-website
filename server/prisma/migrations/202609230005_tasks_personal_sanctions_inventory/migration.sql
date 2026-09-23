ALTER TABLE "WardenTask" ADD COLUMN "completedAt" TIMESTAMP(3);
ALTER TABLE "MoneyTakerTask" ADD COLUMN "completedAt" TIMESTAMP(3);

CREATE TABLE "InventoryItem" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'Allgemein',
  "quantity" DECIMAL(14,2) NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'Stück',
  "minimumStock" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "createdBy" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryItem_nonnegative" CHECK ("quantity" >= 0 AND "minimumStock" >= 0),
  CONSTRAINT "InventoryItem_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "InventoryMovement" (
  "id" UUID NOT NULL,
  "itemId" UUID NOT NULL,
  "before" DECIMAL(14,2) NOT NULL,
  "change" DECIMAL(14,2) NOT NULL,
  "after" DECIMAL(14,2) NOT NULL,
  "userId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note" TEXT,
  CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryMovement_balance" CHECK ("before" >= 0 AND "after" >= 0 AND "after" = "before" + "change"),
  CONSTRAINT "InventoryMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "InventoryMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "InventoryItem_deletedAt_category_name_idx" ON "InventoryItem"("deletedAt", "category", "name");
CREATE INDEX "InventoryMovement_itemId_createdAt_idx" ON "InventoryMovement"("itemId", "createdAt");
CREATE INDEX "InventoryMovement_userId_idx" ON "InventoryMovement"("userId");
INSERT INTO "Permission" ("name") VALUES ('inventory.view'), ('inventory.manage'), ('info-my-sanctions.view') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("rankId", "permissionName")
SELECT r."id", p."name" FROM "Rank" r CROSS JOIN "Permission" p
WHERE (r."id" BETWEEN 10 AND 12 AND p."name" IN ('inventory.view', 'inventory.manage'))
   OR (r."id" BETWEEN 1 AND 12 AND p."name" = 'info-my-sanctions.view')
ON CONFLICT DO NOTHING;
