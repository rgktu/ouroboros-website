DELETE FROM "ChatMessage"
WHERE "channelId" IN (SELECT "id" FROM "ChatChannel" WHERE "key" = 'ANNOUNCEMENTS');

DELETE FROM "ChatChannel" WHERE "key" = 'ANNOUNCEMENTS';