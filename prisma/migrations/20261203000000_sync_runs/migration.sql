-- Senkron merkezi (Saglik ve senkron): her senkron kontrolu/uygulamasinin kaydi (yalnizca ekleme).
--  phase: check (plan hesaplandi) | apply (secilenler uygulandi); trigger: manual | cron
--  status: ok | issues | error | skipped; summary: JSON sayilar (gizli bilgi icermez).
CREATE TABLE "SyncRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "phase" TEXT NOT NULL DEFAULT 'check',
    "trigger" TEXT NOT NULL DEFAULT 'manual',
    "status" TEXT NOT NULL DEFAULT 'ok',
    "summary" TEXT NOT NULL DEFAULT '{}',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME
);

CREATE INDEX "SyncRun_kind_startedAt_idx" ON "SyncRun"("kind", "startedAt");
CREATE INDEX "SyncRun_startedAt_idx" ON "SyncRun"("startedAt");
