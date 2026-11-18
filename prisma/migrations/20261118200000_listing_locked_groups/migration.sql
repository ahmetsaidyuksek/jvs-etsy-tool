-- Profil -> ilan yayilimi: elle duzenlenen gruplar (fiyat / gorseller) profil degisikliklerinden korunur.
-- Mevcut satirlar korunur: yalnizca varsayilanli bir sutun eklenir.

ALTER TABLE "Listing" ADD COLUMN "lockedGroups" TEXT NOT NULL DEFAULT '[]';
