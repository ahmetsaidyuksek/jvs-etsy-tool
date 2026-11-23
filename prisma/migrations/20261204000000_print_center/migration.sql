-- Siparis ve baski merkezi: bos urun (tedarikci urunu) stogu. Yalnizca ekleme (yeni tablolar).
--  BlankProduct: bos urun; BlankStock: urun x renk x beden miktar + dusuk stok esigi; StockMovement: stok hareketi (print|manual|purchase|correction);
--  ProfileStockRule: profil beden on eki -> bos urun eslesmesi.
CREATE TABLE "BlankProduct" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "garmentType" TEXT,
    "supplierCode" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "BlankProduct_name_key" ON "BlankProduct"("name");

CREATE TABLE "BlankStock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "threshold" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BlankStock_productId_fkey" FOREIGN KEY ("productId") REFERENCES "BlankProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BlankStock_productId_color_size_key" ON "BlankStock"("productId", "color", "size");

CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "stockId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "transactionId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_stockId_fkey" FOREIGN KEY ("stockId") REFERENCES "BlankStock" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "StockMovement_stockId_createdAt_idx" ON "StockMovement"("stockId", "createdAt");
CREATE INDEX "StockMovement_transactionId_idx" ON "StockMovement"("transactionId");

CREATE TABLE "ProfileStockRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "sizePrefix" TEXT NOT NULL DEFAULT '',
    "productId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProfileStockRule_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProfileStockRule_productId_fkey" FOREIGN KEY ("productId") REFERENCES "BlankProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ProfileStockRule_profileId_sizePrefix_key" ON "ProfileStockRule"("profileId", "sizePrefix");
CREATE INDEX "ProfileStockRule_productId_idx" ON "ProfileStockRule"("productId");
