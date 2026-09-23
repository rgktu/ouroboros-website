-- Extend the earlier fixed-channel constraint without removing historical groups.
ALTER TABLE "ChatChannel" DROP CONSTRAINT "ChatChannel_fixed_keys";
ALTER TABLE "ChatChannel" ADD CONSTRAINT "ChatChannel_fixed_keys" CHECK (
  ("kind" = 'GROUP' AND "key" IN ('GENERAL', 'MANAGEMENT', 'LEADERSHIP', 'ROUTES', 'SANCTIONS'))
  OR ("kind" = 'DIRECT' AND "key" = 'DM:' || "pairKey")
);
-- Media-only messages have empty text. The API validates text-or-media and writes
-- ChatMessage + ChatAttachment atomically in a transaction.
ALTER TABLE "ChatMessage" DROP CONSTRAINT "ChatMessage_nonempty";
