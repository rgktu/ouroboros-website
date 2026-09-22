ALTER TABLE "ChatMessage" ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "ChatChannel" ("id", "key", "name", "description")
VALUES (gen_random_uuid(), 'ANNOUNCEMENTS', 'Ankündigungen', 'Wichtige interne Mitteilungen.')
ON CONFLICT ("key") DO UPDATE
SET "name" = EXCLUDED."name", "description" = EXCLUDED."description";