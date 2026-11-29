-- Katalog tamamen kullanici tarafindan yonetilir: ana tur -> marka -> model (+ renkler CatalogColor.styleKey = model kimligi).
-- Kullanici istegi (2026-11-29): katalogdaki her sey ve mockup sablonu renkleri silindi.
CREATE TABLE "CatalogCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "CatalogCategory_name_key" ON "CatalogCategory"("name");

CREATE TABLE "CatalogBrand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CatalogBrand_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CatalogCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CatalogBrand_categoryId_name_key" ON "CatalogBrand"("categoryId", "name");

CREATE TABLE "CatalogModel" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "brandId" TEXT NOT NULL,
    "code" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT '',
    "audience" TEXT NOT NULL DEFAULT '',
    "sizes" TEXT NOT NULL DEFAULT '[]',
    "sizeChart" TEXT NOT NULL DEFAULT '{}',
    "fabric" TEXT NOT NULL DEFAULT '',
    "fit" TEXT NOT NULL DEFAULT '',
    "features" TEXT NOT NULL DEFAULT '',
    "care" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CatalogModel_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "CatalogBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CatalogModel_brandId_idx" ON "CatalogModel"("brandId");

-- Eski (koddaki) katalog modelleri silindi: renkleri ve profillerdeki model baglantilari temizlenir
DELETE FROM "CatalogColor";
UPDATE "ListingProfile" SET "catalogStyle" = NULL WHERE "catalogStyle" IS NOT NULL;

-- Mockup sablonu renkleri silinir (mockup'i olan renk silinemez; o renkler kalir)
DELETE FROM "MockupColor" WHERE "id" NOT IN (SELECT "colorId" FROM "LibraryMockup");
