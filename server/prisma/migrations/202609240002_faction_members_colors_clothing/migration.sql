-- CreateTable
CREATE TABLE "FactionColor" (
    "id" UUID NOT NULL,
    "factionId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactionColor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionMember" (
    "id" UUID NOT NULL,
    "factionId" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "rank" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "FactionMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionClothing" (
    "id" UUID NOT NULL,
    "factionId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,

    CONSTRAINT "FactionClothing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FactionColor_factionId_idx" ON "FactionColor"("factionId");

-- CreateIndex
CREATE INDEX "FactionMember_factionId_idx" ON "FactionMember"("factionId");

-- CreateIndex
CREATE INDEX "FactionMember_deletedAt_createdAt_idx" ON "FactionMember"("deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "FactionClothing_factionId_idx" ON "FactionClothing"("factionId");

-- CreateIndex
CREATE INDEX "FactionClothing_deletedAt_createdAt_idx" ON "FactionClothing"("deletedAt", "createdAt");

-- AddForeignKey
ALTER TABLE "FactionColor" ADD CONSTRAINT "FactionColor_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionMember" ADD CONSTRAINT "FactionMember_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionClothing" ADD CONSTRAINT "FactionClothing_factionId_fkey" FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
