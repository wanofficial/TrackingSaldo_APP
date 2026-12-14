CREATE TABLE "TransactionAttachment" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TransactionAttachment_url_key" ON "TransactionAttachment"("url");
CREATE INDEX "TransactionAttachment_transactionId_idx" ON "TransactionAttachment"("transactionId");

ALTER TABLE "TransactionAttachment"
ADD CONSTRAINT "TransactionAttachment_transactionId_fkey"
FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
