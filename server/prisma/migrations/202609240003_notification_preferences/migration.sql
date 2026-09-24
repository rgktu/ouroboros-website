-- AlterTable
ALTER TABLE "User" ADD COLUMN "desktopNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "notificationSoundEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "notificationSound" TEXT NOT NULL DEFAULT 'standard',
ADD COLUMN "messageNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "sanctionNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true;
