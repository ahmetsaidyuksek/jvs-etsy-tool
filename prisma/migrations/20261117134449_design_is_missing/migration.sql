-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Design" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nicheId" TEXT NOT NULL,
    "driveFileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "driveModifiedAt" DATETIME,
    "inkTone" TEXT NOT NULL DEFAULT 'any',
    "isMissing" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Design_nicheId_fkey" FOREIGN KEY ("nicheId") REFERENCES "Niche" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Design" ("createdAt", "displayName", "driveFileId", "driveModifiedAt", "fileName", "id", "inkTone", "mimeType", "nicheId", "thumbnailUrl", "updatedAt") SELECT "createdAt", "displayName", "driveFileId", "driveModifiedAt", "fileName", "id", "inkTone", "mimeType", "nicheId", "thumbnailUrl", "updatedAt" FROM "Design";
DROP TABLE "Design";
ALTER TABLE "new_Design" RENAME TO "Design";
CREATE UNIQUE INDEX "Design_driveFileId_key" ON "Design"("driveFileId");
CREATE INDEX "Design_nicheId_idx" ON "Design"("nicheId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
