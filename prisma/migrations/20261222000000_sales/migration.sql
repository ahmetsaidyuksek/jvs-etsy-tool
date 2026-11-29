-- Satis sayfasi: Etsy siparisleri (yalnizca okunur, alici bilgisi yok) ve Etsy Ads ilan harcamalari
-- CreateTable
CREATE TABLE "SaleOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT '',
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "subtotalCents" INTEGER NOT NULL DEFAULT 0,
    "shippingCents" INTEGER NOT NULL DEFAULT 0,
    "taxCents" INTEGER NOT NULL DEFAULT 0,
    "discountCents" INTEGER NOT NULL DEFAULT 0,
    "totalCents" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "SaleItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "etsyListingId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "shippingCents" INTEGER NOT NULL DEFAULT 0,
    "sku" TEXT,
    "variations" TEXT NOT NULL DEFAULT '[]',
    CONSTRAINT "SaleItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "SaleOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AdsSpend" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "etsyListingId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "views" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "orders" INTEGER NOT NULL DEFAULT 0,
    "revenueCents" INTEGER NOT NULL DEFAULT 0,
    "spendCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "SaleOrder_createdAt_idx" ON "SaleOrder"("createdAt");

-- CreateIndex
CREATE INDEX "SaleItem_orderId_idx" ON "SaleItem"("orderId");

-- CreateIndex
CREATE INDEX "SaleItem_etsyListingId_idx" ON "SaleItem"("etsyListingId");

-- CreateIndex
CREATE INDEX "AdsSpend_periodStart_periodEnd_idx" ON "AdsSpend"("periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "AdsSpend_etsyListingId_idx" ON "AdsSpend"("etsyListingId");

