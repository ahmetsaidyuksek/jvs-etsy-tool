-- Bos mockup cok secimli alanlar (JSON dizi metni; additive). Bos views iken eski viewLabel okuma zamaninda tek gorunum sayilir.
ALTER TABLE "BlankMockup" ADD COLUMN "genders" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "BlankMockup" ADD COLUMN "placements" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "BlankMockup" ADD COLUMN "views" TEXT NOT NULL DEFAULT '[]';
