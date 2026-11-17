-- Profil artik tam bir taslak ilan sablonu. Mevcut satirlar (Listing dahil) oldugu gibi korunur:
-- yalnizca ADD COLUMN (nullable veya varsayilanli) ve tek bir DROP COLUMN kullanilir; hicbir tablo yeniden olusturulmaz.

-- Listing: kisisellestirme, stiller, olculer, otomatik yenileme, vergi, ozellikler, beden x renk fiyatlari
ALTER TABLE "Listing" ADD COLUMN "personalization" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Listing" ADD COLUMN "styles" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Listing" ADD COLUMN "itemWeight" REAL;
ALTER TABLE "Listing" ADD COLUMN "itemLength" REAL;
ALTER TABLE "Listing" ADD COLUMN "itemWidth" REAL;
ALTER TABLE "Listing" ADD COLUMN "itemHeight" REAL;
ALTER TABLE "Listing" ADD COLUMN "itemWeightUnit" TEXT;
ALTER TABLE "Listing" ADD COLUMN "itemDimensionsUnit" TEXT;
ALTER TABLE "Listing" ADD COLUMN "shouldAutoRenew" BOOLEAN;
ALTER TABLE "Listing" ADD COLUMN "isTaxable" BOOLEAN;
ALTER TABLE "Listing" ADD COLUMN "attributes" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Listing" ADD COLUMN "priceMatrix" TEXT NOT NULL DEFAULT '[]';

-- ListingProfile: yeni sablon alanlari
ALTER TABLE "ListingProfile" ADD COLUMN "tags" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "ListingProfile" ADD COLUMN "styles" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "ListingProfile" ADD COLUMN "isSupply" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ListingProfile" ADD COLUMN "itemWeight" REAL;
ALTER TABLE "ListingProfile" ADD COLUMN "itemLength" REAL;
ALTER TABLE "ListingProfile" ADD COLUMN "itemWidth" REAL;
ALTER TABLE "ListingProfile" ADD COLUMN "itemHeight" REAL;
ALTER TABLE "ListingProfile" ADD COLUMN "itemWeightUnit" TEXT;
ALTER TABLE "ListingProfile" ADD COLUMN "itemDimensionsUnit" TEXT;
ALTER TABLE "ListingProfile" ADD COLUMN "shouldAutoRenew" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ListingProfile" ADD COLUMN "isTaxable" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ListingProfile" ADD COLUMN "attributes" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "ListingProfile" ADD COLUMN "personalization" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "ListingProfile" ADD COLUMN "cellOverrides" TEXT NOT NULL DEFAULT '[]';

-- Baslik eki kaldirildi (taslak basligi artik SKU kodu)
ALTER TABLE "ListingProfile" DROP COLUMN "titleSuffix";
