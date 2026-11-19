-- Satislar paneli: Etsy siparis (receipt) ve kalem (transaction) yerel kopyalari. Yalnizca ekleme; mevcut tablolara dokunulmaz.

-- CreateTable
CREATE TABLE "EtsyReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT '',
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "isShipped" BOOLEAN NOT NULL DEFAULT false,
    "country" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "grandtotalCents" INTEGER NOT NULL DEFAULT 0,
    "subtotalCents" INTEGER NOT NULL DEFAULT 0,
    "shippingCents" INTEGER NOT NULL DEFAULT 0,
    "taxCents" INTEGER NOT NULL DEFAULT 0,
    "discountCents" INTEGER NOT NULL DEFAULT 0,
    "raw" TEXT NOT NULL DEFAULT '{}',
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "EtsyTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transactionId" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL,
    "etsyListingId" TEXT NOT NULL,
    "listingId" TEXT,
    "sku" TEXT NOT NULL DEFAULT '',
    "skuCode" TEXT,
    "profileId" TEXT,
    "designNumber" INTEGER,
    "color" TEXT,
    "size" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL DEFAULT '',
    "personalization" TEXT,
    "printed" BOOLEAN NOT NULL DEFAULT false,
    "printedAt" DATETIME,
    CONSTRAINT "EtsyTransaction_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "EtsyReceipt" ("receiptId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "EtsyReceipt_receiptId_key" ON "EtsyReceipt"("receiptId");
CREATE INDEX "EtsyReceipt_createdAt_idx" ON "EtsyReceipt"("createdAt");
CREATE INDEX "EtsyReceipt_isShipped_idx" ON "EtsyReceipt"("isShipped");
CREATE UNIQUE INDEX "EtsyTransaction_transactionId_key" ON "EtsyTransaction"("transactionId");
CREATE INDEX "EtsyTransaction_receiptId_idx" ON "EtsyTransaction"("receiptId");
CREATE INDEX "EtsyTransaction_createdAt_idx" ON "EtsyTransaction"("createdAt");
CREATE INDEX "EtsyTransaction_etsyListingId_idx" ON "EtsyTransaction"("etsyListingId");
CREATE INDEX "EtsyTransaction_printed_idx" ON "EtsyTransaction"("printed");
