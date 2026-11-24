-- Marka katalogu: profilin boş ürün modeli (statik katalog anahtarı, örn. "cc-1717"). Yalnızca yerel; Etsy ile ilgisi yok.
ALTER TABLE "ListingProfile" ADD COLUMN "catalogStyle" TEXT;
