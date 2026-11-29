-- Kisisellestirmeli tasarimlar: ornek deger setleri ve ornek surum etiketi
ALTER TABLE "DesignSpec" ADD COLUMN "samples" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "StudioImage" ADD COLUMN "sampleLabel" TEXT;
