-- Member views now read the original Route fields directly.
ALTER TABLE "Route"
  DROP COLUMN "memberPublication",
  DROP COLUMN "memberTitle",
  DROP COLUMN "memberDescription";
