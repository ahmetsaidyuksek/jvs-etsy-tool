-- Etsy Ads takibi (yalnizca yerel; Etsy API'sinde Ads ucu yok) + "Etsy'de bulunamadi" isareti.
-- Yalnizca ekleme (ADD COLUMN); mevcut satirlara dokunulmaz.

ALTER TABLE "Listing" ADD COLUMN "adsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Listing" ADD COLUMN "etsyMissingAt" DATETIME;
