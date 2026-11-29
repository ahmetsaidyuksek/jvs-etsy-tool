-- Model ayrintilari: Etsy kategorisi (ana turde varsayilan), beden basina maliyet, olmayan beden-renk kombinasyonlari
ALTER TABLE "CatalogCategory" ADD COLUMN "taxonomyId" INTEGER;
ALTER TABLE "CatalogModel" ADD COLUMN "taxonomyId" INTEGER;
ALTER TABLE "CatalogModel" ADD COLUMN "costs" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "CatalogModel" ADD COLUMN "unavailable" TEXT NOT NULL DEFAULT '[]';
