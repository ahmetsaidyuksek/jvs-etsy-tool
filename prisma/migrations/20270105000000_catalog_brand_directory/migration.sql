-- Independent brand directory; retain every existing category/brand/model ID.
CREATE TABLE "CatalogBrandIdentity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "CatalogBrandIdentity_normalizedName_key" ON "CatalogBrandIdentity"("normalizedName");
ALTER TABLE "CatalogBrand" ADD COLUMN "identityId" TEXT REFERENCES "CatalogBrandIdentity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "CatalogBrand_identityId_idx" ON "CatalogBrand"("identityId");

INSERT INTO "CatalogBrandIdentity"("id","name","normalizedName")
SELECT 'legacy-' || MIN("id"), MIN("name"), lower(trim("name"))
FROM "CatalogBrand"
WHERE lower(trim("name")) <> 'unbranded' AND trim("name") <> ''
GROUP BY lower(trim("name"));

UPDATE "CatalogBrand"
SET "identityId" = (SELECT i."id" FROM "CatalogBrandIdentity" i WHERE i."normalizedName"=lower(trim("CatalogBrand"."name")))
WHERE lower(trim("name")) <> 'unbranded';
