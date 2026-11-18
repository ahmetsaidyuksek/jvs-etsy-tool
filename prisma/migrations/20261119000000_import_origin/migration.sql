-- Kaynak (origin) ve Etsy'de olusturulma zamani. Mağazadan içe aktarılan ilan/bölümler Etsy'ye karşı
-- kalıcı olarak SALT OKUNURDUR; yalnızca uygulamanın kendi oluşturduğu kayıtlar Etsy'de değiştirilebilir.
-- Yalnizca ekleme (ADD COLUMN) + veri doldurma; satir silinmez.

ALTER TABLE "Listing" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'app';
ALTER TABLE "Listing" ADD COLUMN "etsyCreatedAt" DATETIME;
ALTER TABLE "Section" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'app';
ALTER TABLE "Section" ADD COLUMN "etsyCreatedAt" DATETIME;

-- Uygulama Etsy'ye hic yazmadi (yazma kilidi hep kapaliydi): bugun var olan her Etsy kimligi iceri aktarmadan gelir.
UPDATE "Listing" SET "origin" = 'imported' WHERE "etsyListingId" IS NOT NULL;
UPDATE "Section" SET "origin" = 'imported' WHERE "etsySectionId" IS NOT NULL;

CREATE INDEX "Listing_origin_idx" ON "Listing"("origin");
