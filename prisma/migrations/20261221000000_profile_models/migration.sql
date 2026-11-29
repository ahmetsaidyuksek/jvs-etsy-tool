-- Cok modelli profil: profilin katalog modelleri ve Style etiketleri (JSON)
ALTER TABLE "ListingProfile" ADD COLUMN "catalogModels" TEXT NOT NULL DEFAULT '[]';
