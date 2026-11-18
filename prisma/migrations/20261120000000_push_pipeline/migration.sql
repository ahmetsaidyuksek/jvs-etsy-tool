-- Etsy gonderim hatti: adim gunlugu, kisisellestirme modu ve video eslemesi.
-- Yalnizca ekleme (ADD COLUMN, hepsi bos olabilir); mevcut satirlara dokunulmaz.

ALTER TABLE "Listing" ADD COLUMN "pushLog" TEXT;
ALTER TABLE "Listing" ADD COLUMN "lastPushMode" TEXT;
ALTER TABLE "Listing" ADD COLUMN "etsyVideoId" TEXT;
ALTER TABLE "Listing" ADD COLUMN "etsyVideoDriveFileId" TEXT;
