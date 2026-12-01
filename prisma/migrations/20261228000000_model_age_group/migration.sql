ALTER TABLE "CatalogModel" ADD COLUMN "ageGroup" TEXT NOT NULL DEFAULT 'adult';
UPDATE "CatalogModel" SET "ageGroup" = 'youth' WHERE lower("audience") LIKE '%youth%';
