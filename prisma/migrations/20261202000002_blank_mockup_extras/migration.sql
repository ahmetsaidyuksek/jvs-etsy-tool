-- Bos mockup ekleri (yalnizca ekleme):
--  1) ProfileMockupLink.isPrimary: "Ana gorsel" (profil + etkin renk basina en fazla bir tane; uygulama katmaninda saglanir).
--  2) ListingImage.colorValue: mockup'tan uretilen gorselin ait oldugu renk (Etsy varyasyon gorselleri icin; NULL = renk yok).
ALTER TABLE "ProfileMockupLink" ADD COLUMN "isPrimary" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ListingImage" ADD COLUMN "colorValue" TEXT;
