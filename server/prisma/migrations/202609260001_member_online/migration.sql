ALTER TABLE "Member"
  ADD COLUMN "isOnline" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "onlineSince" TIMESTAMP(3),
  ADD COLUMN "onlineLocation" TEXT;
