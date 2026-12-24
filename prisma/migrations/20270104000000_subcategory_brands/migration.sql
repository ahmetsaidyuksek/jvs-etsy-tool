-- Associate a main-category brand with one or more Etsy subcategories.
CREATE TABLE "CatalogSubcategoryBrand" (
  "subcategoryId" TEXT NOT NULL,
  "brandId" TEXT NOT NULL,
  PRIMARY KEY ("subcategoryId", "brandId"),
  CONSTRAINT "CatalogSubcategoryBrand_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "CatalogSubcategory" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CatalogSubcategoryBrand_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "CatalogBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CatalogSubcategoryBrand_brandId_idx" ON "CatalogSubcategoryBrand"("brandId");
INSERT OR IGNORE INTO "CatalogSubcategoryBrand" ("subcategoryId","brandId")
SELECT m."subcategoryId",m."brandId" FROM "CatalogModel" m
JOIN "CatalogSubcategory" s ON s."id"=m."subcategoryId"
JOIN "CatalogBrand" b ON b."id"=m."brandId" AND b."categoryId"=s."categoryId"
WHERE m."subcategoryId" IS NOT NULL;
