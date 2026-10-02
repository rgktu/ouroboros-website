ALTER TABLE "User" ADD COLUMN "isProtected" BOOLEAN NOT NULL DEFAULT false;

-- Bind protection to the existing account, independently of future display names.
UPDATE "User"
SET "isProtected" = true, "rankId" = 12, "status" = 'AKTIV', "updatedAt" = CURRENT_TIMESTAMP
WHERE "normalizedName" = 'jordann blackwood';

DELETE FROM "UserPermission"
WHERE "userId" IN (SELECT "id" FROM "User" WHERE "isProtected" = true)
  AND "allowed" = false;
