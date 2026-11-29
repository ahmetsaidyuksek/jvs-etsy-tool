-- Tasarim studyosu: set/kisisellestirme tanimlari, prompt'lar, uretilen gorseller
CREATE TABLE "DesignSpec" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'multi',
    "parts" TEXT NOT NULL DEFAULT '[]',
    "fields" TEXT NOT NULL DEFAULT '[]',
    "promptNotes" TEXT NOT NULL DEFAULT '',
    "instructions" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "DesignSpec_name_key" ON "DesignSpec"("name");

CREATE TABLE "DesignPrompt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "keyword" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "prompt" TEXT NOT NULL,
    "style" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL DEFAULT '',
    "placement" TEXT NOT NULL DEFAULT 'front',
    "ideaId" TEXT,
    "specId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'ai',
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DesignPrompt_specId_fkey" FOREIGN KEY ("specId") REFERENCES "DesignSpec" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "DesignPrompt_status_idx" ON "DesignPrompt"("status");
CREATE INDEX "DesignPrompt_ideaId_idx" ON "DesignPrompt"("ideaId");

CREATE TABLE "StudioImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "promptId" TEXT,
    "parentId" TEXT,
    "variant" TEXT NOT NULL DEFAULT 'dark',
    "model" TEXT NOT NULL,
    "imageSize" TEXT NOT NULL DEFAULT '2K',
    "aspectRatio" TEXT NOT NULL DEFAULT '1:1',
    "background" TEXT NOT NULL DEFAULT 'white',
    "driveFileId" TEXT,
    "mimeType" TEXT NOT NULL DEFAULT 'image/png',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'generated',
    "error" TEXT,
    "costUsd" REAL NOT NULL DEFAULT 0,
    "exportedSkuId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudioImage_promptId_fkey" FOREIGN KEY ("promptId") REFERENCES "DesignPrompt" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "StudioImage_promptId_idx" ON "StudioImage"("promptId");
CREATE INDEX "StudioImage_status_idx" ON "StudioImage"("status");
