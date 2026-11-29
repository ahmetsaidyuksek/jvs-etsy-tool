-- Katalog model renkleri (kullanici ekler; eski statik renk listeleri kaldirildi)
CREATE TABLE "CatalogColor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "styleKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT,
    "shade" TEXT NOT NULL DEFAULT 'light',
    "rank" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "CatalogColor_styleKey_name_key" ON "CatalogColor"("styleKey", "name");
CREATE INDEX "CatalogColor_styleKey_idx" ON "CatalogColor"("styleKey");
