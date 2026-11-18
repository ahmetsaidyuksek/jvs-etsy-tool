-- "Fiyat neye gore degissin" (Etsy: Prices vary for each ...) + beden grubu fiyatlari.
-- Yalnizca ekleme (ADD COLUMN); mevcut satirlara dokunulmaz. priceVaryOn bos = mevcut fiyatlardan cikar.

ALTER TABLE "ListingProfile" ADD COLUMN "priceVaryOn" TEXT;
ALTER TABLE "ListingProfile" ADD COLUMN "sizeGroupPrices" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Listing" ADD COLUMN "priceVaryOn" TEXT;
