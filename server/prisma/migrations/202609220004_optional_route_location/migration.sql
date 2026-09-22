-- Match the compact route form: only the route name is mandatory.
-- Existing location values and route relationships remain unchanged.
ALTER TABLE "Route" ALTER COLUMN "location" DROP NOT NULL;
