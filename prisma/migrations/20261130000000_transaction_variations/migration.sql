-- Satis kalemlerinde tum varyasyon cevaplari (ad/deger, en fazla 3) JSON olarak. Yalnizca ekleme; renk/beden sutunlari aynen kalir.
ALTER TABLE "EtsyTransaction" ADD COLUMN "variations" TEXT;
