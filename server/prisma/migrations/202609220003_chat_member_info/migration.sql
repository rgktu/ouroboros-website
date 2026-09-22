-- CreateTable
CREATE TABLE "ChatChannel" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "content" VARCHAR(4000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberRule" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'ALLGEMEIN',
    "description" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "position" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "MemberRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberVehicle" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "plate" TEXT,
    "color" TEXT,
    "usage" TEXT,
    "location" TEXT,
    "status" TEXT NOT NULL DEFAULT 'VERFÜGBAR',
    "description" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "MemberVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberProperty" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "type" TEXT,
    "description" TEXT,
    "usage" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "accessRule" TEXT,
    "contactName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "MemberProperty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberConcept" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT NOT NULL,
    "version" TEXT,
    "date" TIMESTAMP(3),
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "MemberConcept_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChatChannel_key_key" ON "ChatChannel"("key");

-- CreateIndex
CREATE INDEX "ChatMessage_channelId_createdAt_id_idx" ON "ChatMessage"("channelId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "MemberRule_status_deletedAt_createdAt_idx" ON "MemberRule"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "MemberVehicle_status_deletedAt_createdAt_idx" ON "MemberVehicle"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "MemberProperty_status_deletedAt_createdAt_idx" ON "MemberProperty"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "MemberConcept_status_deletedAt_createdAt_idx" ON "MemberConcept"("status", "deletedAt", "createdAt");

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ChatChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ChatChannel" ADD CONSTRAINT "ChatChannel_fixed_keys" CHECK ("key" IN ('GENERAL', 'MANAGEMENT', 'LEADERSHIP', 'ROUTES', 'SANCTIONS'));
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_nonempty" CHECK (length(btrim("content")) > 0);
ALTER TABLE "MemberRule" ADD CONSTRAINT "MemberRule_position_positive" CHECK ("position" > 0);
ALTER TABLE "MemberConcept" ADD CONSTRAINT "MemberConcept_http_url" CHECK ("url" ~* '^https?://');

INSERT INTO "Permission" ("name") VALUES ('memberInfo.view'), ('memberInfo.manage') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("rankId", "permissionName") SELECT "id", 'memberInfo.view' FROM "Rank" WHERE "id" BETWEEN 1 AND 12 ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("rankId", "permissionName") SELECT "id", 'memberInfo.manage' FROM "Rank" WHERE "id" BETWEEN 8 AND 12 ON CONFLICT DO NOTHING;

INSERT INTO "ChatChannel" ("id", "key", "name", "description") VALUES
  (gen_random_uuid(), 'GENERAL', 'Allgemein', 'Der interne Familienchat.'),
  (gen_random_uuid(), 'MANAGEMENT', 'Leitung', 'Austausch der erweiterten Leitung.'),
  (gen_random_uuid(), 'LEADERSHIP', 'Leadership', 'Der interne Kreis der Führung.'),
  (gen_random_uuid(), 'ROUTES', 'Routenverwaltung', 'Interner Bereich der Routenverwaltung.'),
  (gen_random_uuid(), 'SANCTIONS', 'Sanktionen', 'Interner Bereich für Sanktionen und Money-Taker-Aufgaben.')
ON CONFLICT ("key") DO NOTHING;
