-- Pairs the two ledger rows of an internal transfer so the fund-flow report can
-- separate internal movements from external income/expense.
ALTER TABLE "Transaction" ADD COLUMN "transferGroupId" UUID;

CREATE INDEX "Transaction_transferGroupId_idx" ON "Transaction"("transferGroupId");
