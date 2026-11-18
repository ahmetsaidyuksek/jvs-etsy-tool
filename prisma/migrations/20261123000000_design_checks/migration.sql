-- Tasarim yukleme kontrolleri: yuklenen dosyanin SHA-256 ozeti (tekrar yukleme tespiti icin).
-- Yalnizca ekleme; mevcut satirlara dokunulmaz (eski/Drive'dan ice aktarilan dosyalarda NULL kalir).

ALTER TABLE "SkuFile" ADD COLUMN "contentHash" TEXT;

CREATE INDEX "SkuFile_contentHash_idx" ON "SkuFile"("contentHash");
