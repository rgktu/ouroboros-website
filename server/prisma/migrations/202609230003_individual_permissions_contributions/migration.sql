ALTER TABLE "UserPermission" ADD COLUMN "allowed" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ContributionPayment" ADD COLUMN "note" TEXT;
ALTER TABLE "Route" ADD COLUMN "memberPublication" TEXT NOT NULL DEFAULT 'INTERN',
  ADD COLUMN "memberTitle" TEXT, ADD COLUMN "memberDescription" TEXT;

INSERT INTO "Permission" ("name")
SELECT area || '.' || action FROM
  (VALUES ('info-rules'), ('info-vehicles'), ('info-properties'), ('info-concept')) AS areas(area)
  CROSS JOIN (VALUES ('view'), ('manage')) AS actions(action)
ON CONFLICT DO NOTHING;
INSERT INTO "Permission" ("name")
SELECT area || '.view' FROM
  (VALUES ('info-members'), ('info-sanctions'), ('info-routes'), ('warden'), ('money'), ('home'), ('search')) AS areas(area)
ON CONFLICT DO NOTHING;

-- Preserve existing broad member-information access as explicit granular defaults.
INSERT INTO "RolePermission" ("rankId", "permissionName")
SELECT rp."rankId", p."name" FROM "RolePermission" rp CROSS JOIN "Permission" p
WHERE (rp."permissionName" = 'memberInfo.view' AND p."name" LIKE 'info-%.view')
   OR (rp."permissionName" = 'memberInfo.manage' AND p."name" LIKE 'info-%.manage')
ON CONFLICT DO NOTHING;
INSERT INTO "UserPermission" ("userId", "permissionName")
SELECT up."userId", p."name" FROM "UserPermission" up CROSS JOIN "Permission" p
WHERE (up."permissionName" = 'memberInfo.view' AND p."name" LIKE 'info-%.view')
   OR (up."permissionName" = 'memberInfo.manage' AND p."name" LIKE 'info-%.manage')
ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("rankId", "permissionName")
SELECT r."id", p."name" FROM "Rank" r CROSS JOIN "Permission" p
WHERE (r."id" BETWEEN 1 AND 12 AND p."name" IN ('home.view', 'search.view', 'info-routes.view'))
   OR (r."id" BETWEEN 8 AND 12 AND p."name" IN ('warden.view', 'money.view'))
ON CONFLICT DO NOTHING;
INSERT INTO "Setting" ("key", "value", "updatedAt") VALUES ('weeklyAmount', '50000', NOW())
ON CONFLICT ("key") DO UPDATE SET "value" = '50000', "updatedAt" = NOW() WHERE "Setting"."value" = '0';
