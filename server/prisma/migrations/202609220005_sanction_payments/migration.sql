ALTER TABLE "Sanction" ADD COLUMN "received" DECIMAL(14,2) NOT NULL DEFAULT 0;

CREATE TABLE "SanctionPayment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sanctionId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SanctionPayment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SanctionPayment_sanctionId_idx" ON "SanctionPayment"("sanctionId");
CREATE INDEX "SanctionPayment_createdAt_idx" ON "SanctionPayment"("createdAt");

ALTER TABLE "SanctionPayment" ADD CONSTRAINT "SanctionPayment_sanctionId_fkey"
  FOREIGN KEY ("sanctionId") REFERENCES "Sanction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;