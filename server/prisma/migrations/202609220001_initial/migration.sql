-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Rank" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Rank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "name" TEXT NOT NULL,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "rankId" INTEGER NOT NULL,
    "permissionName" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("rankId","permissionName")
);

-- CreateTable
CREATE TABLE "UserPermission" (
    "userId" UUID NOT NULL,
    "permissionName" TEXT NOT NULL,

    CONSTRAINT "UserPermission_pkey" PRIMARY KEY ("userId","permissionName")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "icName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "rankId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdBy" TEXT,
    "lastLogin" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "actorName" TEXT NOT NULL,
    "actorRank" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "beforeData" JSONB,
    "afterData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" UUID NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ContributionPayment" (
    "id" UUID NOT NULL,
    "contributionId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContributionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Route" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "description" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Route_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Family" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "phone" TEXT,
    "routeId" UUID,
    "since" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "agreement" TEXT,
    "incomingAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "outgoingAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "ourShare" TEXT,
    "theirShare" TEXT,
    "rhythm" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Family_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Civilian" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "routeId" UUID,
    "activity" TEXT,
    "since" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "contribution" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "agreement" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Civilian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "affiliation" TEXT,
    "role" TEXT,
    "phone" TEXT,
    "radio" TEXT,
    "routeId" UUID,
    "factionId" UUID,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteRule" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "routeId" UUID,
    "category" TEXT,
    "description" TEXT,
    "rules" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "RouteRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClothingRule" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "routeId" UUID,
    "description" TEXT,
    "rules" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "ClothingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Agreement" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "counterparty" TEXT NOT NULL,
    "routeId" UUID,
    "familyId" UUID,
    "civilianId" UUID,
    "factionId" UUID,
    "type" TEXT,
    "ourShare" TEXT,
    "theirShare" TEXT,
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "rhythm" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "description" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Agreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WardenTask" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "dueAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "notes" TEXT,
    "routeId" UUID,
    "familyId" UUID,
    "civilianId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "WardenTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyContribution" (
    "id" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "week" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "expected" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "received" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "notes" TEXT,
    "name" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "processedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "WeeklyContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sanction" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "memberId" UUID NOT NULL,
    "catalogId" UUID,
    "reason" TEXT,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "notes" TEXT,
    "rank" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "processedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Sanction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SanctionCatalogEntry" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "description" TEXT,
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "measure" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'LEICHT',
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "SanctionCatalogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoneyTakerTask" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "dueAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "notes" TEXT,
    "memberId" UUID,
    "week" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "MoneyTakerTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Member" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 1,
    "phone" TEXT,
    "joinedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "userId" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Faction" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "leadership" TEXT,
    "deputy" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "description" TEXT,
    "relationship" TEXT NOT NULL DEFAULT 'UNBEKANNT',
    "relationshipDescription" TEXT,
    "relationshipSince" TIMESTAMP(3),
    "lastIncident" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "Faction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionContact" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "factionId" UUID NOT NULL,
    "role" TEXT,
    "phone" TEXT,
    "radio" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "FactionContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionBusiness" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "factionId" UUID NOT NULL,
    "description" TEXT,
    "routeId" UUID,
    "agreementId" UUID,
    "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "share" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "FactionBusiness_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionInformation" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "factionId" UUID NOT NULL,
    "value" TEXT,
    "category" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "FactionInformation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionRoute" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "factionId" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'NUTZT',
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "FactionRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadershipTask" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "dueAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "notes" TEXT,
    "memberId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "LeadershipTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadershipDecision" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "decision" TEXT,
    "date" TIMESTAMP(3),
    "memberId" UUID,
    "status" TEXT NOT NULL DEFAULT 'OFFEN',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "LeadershipDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadershipMeeting" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "participants" TEXT,
    "topics" TEXT,
    "result" TEXT,
    "status" TEXT NOT NULL DEFAULT 'GEPLANT',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "LeadershipMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadershipNote" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "text" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "date" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'AKTIV',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "LeadershipNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Rank_name_key" ON "Rank"("name");

-- CreateIndex
CREATE UNIQUE INDEX "User_normalizedName_key" ON "User"("normalizedName");

-- CreateIndex
CREATE INDEX "User_status_rankId_idx" ON "User"("status", "rankId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_area_action_actorRank_idx" ON "AuditLog"("area", "action", "actorRank");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_filename_key" ON "Attachment"("filename");

-- CreateIndex
CREATE INDEX "Attachment_entityType_entityId_idx" ON "Attachment"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "ContributionPayment_contributionId_idx" ON "ContributionPayment"("contributionId");

-- CreateIndex
CREATE INDEX "ContributionPayment_createdAt_idx" ON "ContributionPayment"("createdAt");

-- CreateIndex
CREATE INDEX "Route_status_deletedAt_createdAt_idx" ON "Route"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Family_routeId_idx" ON "Family"("routeId");

-- CreateIndex
CREATE INDEX "Family_status_deletedAt_createdAt_idx" ON "Family"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Civilian_routeId_idx" ON "Civilian"("routeId");

-- CreateIndex
CREATE INDEX "Civilian_status_deletedAt_createdAt_idx" ON "Civilian"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Contact_routeId_idx" ON "Contact"("routeId");

-- CreateIndex
CREATE INDEX "Contact_factionId_idx" ON "Contact"("factionId");

-- CreateIndex
CREATE INDEX "Contact_status_deletedAt_createdAt_idx" ON "Contact"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "RouteRule_routeId_idx" ON "RouteRule"("routeId");

-- CreateIndex
CREATE INDEX "RouteRule_status_deletedAt_createdAt_idx" ON "RouteRule"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "ClothingRule_routeId_idx" ON "ClothingRule"("routeId");

-- CreateIndex
CREATE INDEX "ClothingRule_status_deletedAt_createdAt_idx" ON "ClothingRule"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Agreement_routeId_idx" ON "Agreement"("routeId");

-- CreateIndex
CREATE INDEX "Agreement_familyId_idx" ON "Agreement"("familyId");

-- CreateIndex
CREATE INDEX "Agreement_civilianId_idx" ON "Agreement"("civilianId");

-- CreateIndex
CREATE INDEX "Agreement_factionId_idx" ON "Agreement"("factionId");

-- CreateIndex
CREATE INDEX "Agreement_status_deletedAt_createdAt_idx" ON "Agreement"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "WardenTask_routeId_idx" ON "WardenTask"("routeId");

-- CreateIndex
CREATE INDEX "WardenTask_familyId_idx" ON "WardenTask"("familyId");

-- CreateIndex
CREATE INDEX "WardenTask_civilianId_idx" ON "WardenTask"("civilianId");

-- CreateIndex
CREATE INDEX "WardenTask_status_deletedAt_createdAt_idx" ON "WardenTask"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "WeeklyContribution_memberId_idx" ON "WeeklyContribution"("memberId");

-- CreateIndex
CREATE INDEX "WeeklyContribution_status_deletedAt_createdAt_idx" ON "WeeklyContribution"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyContribution_memberId_week_year_key" ON "WeeklyContribution"("memberId", "week", "year");

-- CreateIndex
CREATE INDEX "Sanction_memberId_idx" ON "Sanction"("memberId");

-- CreateIndex
CREATE INDEX "Sanction_catalogId_idx" ON "Sanction"("catalogId");

-- CreateIndex
CREATE INDEX "Sanction_status_deletedAt_createdAt_idx" ON "Sanction"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "SanctionCatalogEntry_status_deletedAt_createdAt_idx" ON "SanctionCatalogEntry"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "MoneyTakerTask_memberId_idx" ON "MoneyTakerTask"("memberId");

-- CreateIndex
CREATE INDEX "MoneyTakerTask_status_deletedAt_createdAt_idx" ON "MoneyTakerTask"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Member_userId_key" ON "Member"("userId");

-- CreateIndex
CREATE INDEX "Member_userId_idx" ON "Member"("userId");

-- CreateIndex
CREATE INDEX "Member_status_deletedAt_createdAt_idx" ON "Member"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Faction_status_deletedAt_createdAt_idx" ON "Faction"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Faction_name_key" ON "Faction"("name");

-- CreateIndex
CREATE INDEX "FactionContact_factionId_idx" ON "FactionContact"("factionId");

-- CreateIndex
CREATE INDEX "FactionContact_status_deletedAt_createdAt_idx" ON "FactionContact"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "FactionBusiness_factionId_idx" ON "FactionBusiness"("factionId");

-- CreateIndex
CREATE INDEX "FactionBusiness_routeId_idx" ON "FactionBusiness"("routeId");

-- CreateIndex
CREATE INDEX "FactionBusiness_agreementId_idx" ON "FactionBusiness"("agreementId");

-- CreateIndex
CREATE INDEX "FactionBusiness_status_deletedAt_createdAt_idx" ON "FactionBusiness"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "FactionInformation_factionId_idx" ON "FactionInformation"("factionId");

-- CreateIndex
CREATE INDEX "FactionInformation_status_deletedAt_createdAt_idx" ON "FactionInformation"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "FactionRoute_factionId_idx" ON "FactionRoute"("factionId");

-- CreateIndex
CREATE INDEX "FactionRoute_routeId_idx" ON "FactionRoute"("routeId");

-- CreateIndex
CREATE INDEX "FactionRoute_status_deletedAt_createdAt_idx" ON "FactionRoute"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FactionRoute_factionId_routeId_key" ON "FactionRoute"("factionId", "routeId");

-- CreateIndex
CREATE INDEX "LeadershipTask_memberId_idx" ON "LeadershipTask"("memberId");

-- CreateIndex
CREATE INDEX "LeadershipTask_status_deletedAt_createdAt_idx" ON "LeadershipTask"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "LeadershipDecision_memberId_idx" ON "LeadershipDecision"("memberId");

-- CreateIndex
CREATE INDEX "LeadershipDecision_status_deletedAt_createdAt_idx" ON "LeadershipDecision"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "LeadershipMeeting_status_deletedAt_createdAt_idx" ON "LeadershipMeeting"("status", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "LeadershipNote_status_deletedAt_createdAt_idx" ON "LeadershipNote"("status", "deletedAt", "createdAt");

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_rankId_fkey" FOREIGN KEY ("rankId") REFERENCES "Rank"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionName_fkey" FOREIGN KEY ("permissionName") REFERENCES "Permission"("name") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_permissionName_fkey" FOREIGN KEY ("permissionName") REFERENCES "Permission"("name") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_rankId_fkey" FOREIGN KEY ("rankId") REFERENCES "Rank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContributionPayment" ADD CONSTRAINT "ContributionPayment_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "WeeklyContribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Family" ADD CONSTRAINT "Family_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Civilian" ADD CONSTRAINT "Civilian_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteRule" ADD CONSTRAINT "RouteRule_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClothingRule" ADD CONSTRAINT "ClothingRule_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_civilianId_fkey" FOREIGN KEY ("civilianId") REFERENCES "Civilian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WardenTask" ADD CONSTRAINT "WardenTask_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WardenTask" ADD CONSTRAINT "WardenTask_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WardenTask" ADD CONSTRAINT "WardenTask_civilianId_fkey" FOREIGN KEY ("civilianId") REFERENCES "Civilian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyContribution" ADD CONSTRAINT "WeeklyContribution_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sanction" ADD CONSTRAINT "Sanction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sanction" ADD CONSTRAINT "Sanction_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "SanctionCatalogEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyTakerTask" ADD CONSTRAINT "MoneyTakerTask_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionContact" ADD CONSTRAINT "FactionContact_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionBusiness" ADD CONSTRAINT "FactionBusiness_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionBusiness" ADD CONSTRAINT "FactionBusiness_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionBusiness" ADD CONSTRAINT "FactionBusiness_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "Agreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionInformation" ADD CONSTRAINT "FactionInformation_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionRoute" ADD CONSTRAINT "FactionRoute_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionRoute" ADD CONSTRAINT "FactionRoute_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadershipTask" ADD CONSTRAINT "LeadershipTask_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadershipDecision" ADD CONSTRAINT "LeadershipDecision_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
