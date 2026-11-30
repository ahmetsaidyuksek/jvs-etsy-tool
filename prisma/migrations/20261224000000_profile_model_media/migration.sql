-- Profil: ilana eklenmeyecek model gorselleri (profil bazinda kapatma)
ALTER TABLE "ListingProfile" ADD COLUMN "modelMediaOff" TEXT NOT NULL DEFAULT '[]';
