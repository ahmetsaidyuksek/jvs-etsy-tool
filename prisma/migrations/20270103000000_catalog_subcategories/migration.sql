-- Additive: existing categories, brands, models, profiles and IDs are unchanged.
CREATE TABLE "CatalogSubcategory" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "categoryId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "taxonomyId" INTEGER,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CatalogSubcategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CatalogCategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CatalogSubcategory_categoryId_name_key" ON "CatalogSubcategory"("categoryId", "name");
ALTER TABLE "CatalogModel" ADD COLUMN "subcategoryId" TEXT REFERENCES "CatalogSubcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "CatalogModel_subcategoryId_idx" ON "CatalogModel"("subcategoryId");
