-- Etsy hesap hareketleri (ledger), yorumlar ve magaza sayac gecmisi. Yalnizca yeni tablolar; hepsi Etsy'den SALT-OKUNUR doldurulur.
CREATE TABLE "EtsyLedgerEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entryId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "description" TEXT NOT NULL DEFAULT '',
    "ledgerType" TEXT NOT NULL DEFAULT '',
    "referenceType" TEXT NOT NULL DEFAULT '',
    "referenceId" TEXT,
    "balanceCents" INTEGER,
    "raw" TEXT NOT NULL DEFAULT '{}',
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EtsyLedgerEntry_entryId_key" ON "EtsyLedgerEntry"("entryId");
CREATE INDEX "EtsyLedgerEntry_createdAt_idx" ON "EtsyLedgerEntry"("createdAt");
CREATE INDEX "EtsyLedgerEntry_ledgerType_referenceType_idx" ON "EtsyLedgerEntry"("ledgerType", "referenceType");

CREATE TABLE "EtsyReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reviewKey" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "transactionId" TEXT,
    "rating" INTEGER NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "language" TEXT,
    "imageUrl" TEXT,
    "createdAt" DATETIME NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    "seenAt" DATETIME,
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EtsyReview_reviewKey_key" ON "EtsyReview"("reviewKey");
CREATE INDEX "EtsyReview_createdAt_idx" ON "EtsyReview"("createdAt");
CREATE INDEX "EtsyReview_transactionId_idx" ON "EtsyReview"("transactionId");
CREATE INDEX "EtsyReview_listingId_idx" ON "EtsyReview"("listingId");
CREATE INDEX "EtsyReview_rating_idx" ON "EtsyReview"("rating");

CREATE TABLE "ShopStatSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "day" TEXT NOT NULL,
    "numFavorers" INTEGER,
    "reviewCount" INTEGER,
    "reviewAverage" REAL,
    "soldCount" INTEGER,
    "activeListings" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ShopStatSnapshot_day_key" ON "ShopStatSnapshot"("day");
