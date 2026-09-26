ALTER TABLE "SanctionCatalogEntry" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
WITH ordered AS (SELECT "id", row_number() OVER (ORDER BY "category", "name", "id") AS n FROM "SanctionCatalogEntry")
UPDATE "SanctionCatalogEntry" c SET "sortOrder" = ordered.n FROM ordered WHERE c."id" = ordered."id";
CREATE TABLE "DutySession" (
  "id" UUID PRIMARY KEY, "memberId" UUID NOT NULL REFERENCES "Member"("id") ON DELETE RESTRICT,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3), "durationSeconds" INTEGER, "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("source" IN ('MANUAL', 'FIVEM', 'TAURI')),
  CHECK (("endedAt" IS NULL AND "durationSeconds" IS NULL) OR
    ("endedAt" IS NOT NULL AND "durationSeconds" IS NOT NULL AND "endedAt" >= "startedAt" AND "durationSeconds" = FLOOR(EXTRACT(EPOCH FROM ("endedAt" - "startedAt")))::integer))
);
CREATE INDEX "DutySession_memberId_startedAt_idx" ON "DutySession"("memberId", "startedAt");
CREATE INDEX "DutySession_userId_idx" ON "DutySession"("userId");
CREATE UNIQUE INDEX "DutySession_active_member" ON "DutySession"("memberId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "DutySession_active_user" ON "DutySession"("userId") WHERE "endedAt" IS NULL;
INSERT INTO "DutySession" ("id", "memberId", "userId", "startedAt")
SELECT md5("id"::text || ':duty')::uuid, "id", "userId", LEAST("onlineSince", CURRENT_TIMESTAMP)
FROM "Member" WHERE "isOnline" AND "onlineSince" IS NOT NULL AND "userId" IS NOT NULL;
