-- Additive migration: preserve all existing channels, messages, members and documents.
ALTER TABLE "User" ADD COLUMN "messageSound" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ChatChannel" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'GROUP', ADD COLUMN "pairKey" TEXT;
CREATE UNIQUE INDEX "ChatChannel_pairKey_key" ON "ChatChannel"("pairKey");
ALTER TABLE "ChatChannel" ADD CONSTRAINT "ChatChannel_kind_check"
  CHECK (("kind" = 'GROUP' AND "pairKey" IS NULL) OR ("kind" = 'DIRECT' AND "pairKey" IS NOT NULL));
ALTER TABLE "ChatMessage" ADD COLUMN "sequence" SERIAL;
-- Give historic messages a stable order before enabling incremental delivery/read markers.
WITH ordered AS (SELECT id, row_number() OVER (ORDER BY "createdAt", id)::integer AS n FROM "ChatMessage")
UPDATE "ChatMessage" m SET "sequence" = ordered.n FROM ordered WHERE m.id = ordered.id;
SELECT setval(pg_get_serial_sequence('"ChatMessage"', 'sequence'), COALESCE(MAX("sequence"), 0) + 1, false) FROM "ChatMessage";
CREATE UNIQUE INDEX "ChatMessage_sequence_key" ON "ChatMessage"("sequence");
CREATE INDEX "ChatMessage_channelId_sequence_idx" ON "ChatMessage"("channelId", "sequence");
CREATE TABLE "ChatParticipant" (
  "channelId" UUID NOT NULL REFERENCES "ChatChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "lastReadSequence" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("channelId", "userId")
);
CREATE INDEX "ChatParticipant_userId_idx" ON "ChatParticipant"("userId");
CREATE TABLE "ChatAttachment" (
  "id" UUID NOT NULL PRIMARY KEY,
  "messageId" UUID NOT NULL REFERENCES "ChatMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "filename" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('IMAGE', 'AUDIO')),
  "size" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ChatAttachment_messageId_key" ON "ChatAttachment"("messageId");
CREATE UNIQUE INDEX "ChatAttachment_filename_key" ON "ChatAttachment"("filename");
-- Old channels stay archived in place. Active channels are chosen by the central catalogue.
UPDATE "ChatChannel" SET name = 'Verwaltung', description = 'Austausch der Verwaltung.' WHERE key = 'MANAGEMENT';
