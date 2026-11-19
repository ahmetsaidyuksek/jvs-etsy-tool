-- Genel varyasyon modeli (1-3 varyasyon). Yalnizca ekleme: yeni bir ADD COLUMN; mevcut sutunlara/satirlara dokunulmaz.
-- variationsJson bos = eski sutunlardan (sizeOptions, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices) turetilir
-- (uygulama okurken bunu yapar), bu yuzden veri kopyalama ZORUNLU degildir; kopyalamak icin:
--   npx tsx scripts/migrate-variations.ts [--db dosya] [--dry]   (idempotent; uzak icin --url ... --allow-remote)
-- Geri alma: sutun silinmeden birakilir; eski sutunlar her kayitta modelle birlikte guncel tutulur.
ALTER TABLE "ListingProfile" ADD COLUMN "variationsJson" TEXT;
