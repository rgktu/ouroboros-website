-- Logos have their own storage metadata. Existing attachments are not changed or copied.
CREATE TABLE "FactionLogo" (
    "id" UUID NOT NULL,
    "factionId" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FactionLogo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FactionLogo_factionId_key" ON "FactionLogo"("factionId");
CREATE UNIQUE INDEX "FactionLogo_filename_key" ON "FactionLogo"("filename");
ALTER TABLE "FactionLogo" ADD CONSTRAINT "FactionLogo_factionId_fkey"
    FOREIGN KEY ("factionId") REFERENCES "Faction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
