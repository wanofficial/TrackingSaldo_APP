-- CreateTable: Saldo becomes the main fund entity above Project.
CREATE TABLE "Saldo" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "balance" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Saldo_pkey" PRIMARY KEY ("id")
);

-- AlterTable: add the nullable column first so existing rows can be backfilled.
ALTER TABLE "Project" ADD COLUMN "saldoId" UUID;

-- Backfill: every existing project is grouped under one fund whose balance
-- equals the existing ledger (income - expense), so the stored balance starts
-- consistent with the transaction history. Empty databases get no default row;
-- the API creates one on demand.
INSERT INTO "Saldo" ("id", "code", "name", "description", "balance", "updatedAt")
SELECT
    gen_random_uuid(),
    'SALDO-UTAMA',
    'Saldo Utama',
    'Saldo hasil migrasi data lama',
    ledger.balance,
    CURRENT_TIMESTAMP
FROM (
    SELECT COALESCE(SUM(CASE WHEN "type" = 'INCOME' THEN "amount" ELSE -"amount" END), 0) AS balance
    FROM "Transaction"
) AS ledger
WHERE EXISTS (SELECT 1 FROM "Project");

UPDATE "Project"
SET "saldoId" = (SELECT "id" FROM "Saldo" WHERE "code" = 'SALDO-UTAMA');

ALTER TABLE "Project" ALTER COLUMN "saldoId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Saldo_code_key" ON "Saldo"("code");
CREATE INDEX "Saldo_createdAt_idx" ON "Saldo"("createdAt");
CREATE INDEX "Project_saldoId_status_createdAt_idx" ON "Project"("saldoId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_saldoId_fkey" FOREIGN KEY ("saldoId") REFERENCES "Saldo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
