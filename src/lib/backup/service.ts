import "server-only";
import { notify } from "@/lib/notifications/service";
import { ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { prisma } from "@/lib/db";
import { getModels } from "@/lib/admin/data";
import { lowerFirst } from "@/lib/admin/models";
import { logActivity } from "@/lib/activity/log";
import {
  DriveError,
  getConnectionInfo,
  listChildren,
  trashFile,
  uploadSmallFile,
} from "@/lib/drive";
import { encryptBackup } from "./crypto";
import {
  BACKUP_KEEP,
  backupFileName,
  buildBackup,
  selectBackupsToDelete,
  type BackupFile,
} from "./format";

type Delegate = { findMany(args?: unknown): Promise<Record<string, unknown>[]> };

async function appliedMigrations(): Promise<string[]> {
  try {
    const rows = await prisma.$queryRawUnsafe<{ name: string }[]>("select name from _app_migrations order by name");
    return rows.map((r) => String(r.name));
  } catch {
    // Yerel (prisma migrate) kurulumda tablo olmayabilir: migration klasor adlarina dus.
  }
  try {
    const entries = await readdir(join(process.cwd(), "prisma", "migrations"), { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

/** Tum Prisma modellerinin (admin paneliyle ayni ustveri) tum satirlari + migration listesi. */
export async function collectBackup(now: Date = new Date()): Promise<BackupFile> {
  const models = await getModels();
  const tables: Record<string, { fields: { name: string; type: string }[]; rows: Record<string, unknown>[] }> = {};
  for (const [name, meta] of models) {
    const d = (prisma as unknown as Record<string, Delegate | undefined>)[lowerFirst(name)];
    if (!d) throw new Error(`Database delegate not found: ${name}`);
    tables[name] = {
      fields: meta.fields.map((f) => ({ name: f.name, type: f.type })),
      rows: await d.findMany(),
    };
  }
  return buildBackup({ createdAt: now, migrations: await appliedMigrations(), tables });
}

export type DriveBackupResult =
  | { ok: true; fileName: string; bytes: number; tables: number; rows: number; trashed: number }
  | { ok: false; reason: "not-connected" | "no-secret" | "error"; message: string };

function countRows(b: BackupFile): number {
  return Object.values(b.tables).reduce((n, t) => n + t.rows.length, 0);
}

/** Yedegi gzip + AES-256-GCM ile Drive'daki "Backups" klasorune yukler; son 8'i tutar. Asla atmaz. */
export async function runDriveBackup(trigger: "cron" | "manual"): Promise<DriveBackupResult> {
  const finish = async (r: DriveBackupResult): Promise<DriveBackupResult> => {
    if (r.ok) {
      await logActivity({
        action: "backup.drive",
        entityType: "backup",
        label: `Backed up to Drive: ${r.fileName}`,
        details: { trigger, bytes: r.bytes, tables: r.tables, rows: r.rows, trashed: r.trashed },
      });
    } else {
      await logActivity({
        action: "backup.drive",
        entityType: "backup",
        label: `Drive backup failed: ${r.message}`,
        details: { trigger, reason: r.reason },
        level: r.reason === "error" ? "error" : "warn",
      });
      if (r.reason === "error") await notify({ kind: "backupFailed", vars: { message: r.message.slice(0, 160) }, href: "/settings#senkron", dedupeKey: `backupFailed:${new Date().toISOString().slice(0, 10)}` });
    }
    return r;
  };

  try {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
      return finish({ ok: false, reason: "no-secret", message: "SESSION_SECRET is missing." });
    }
    if (!(await getConnectionInfo())) {
      return finish({ ok: false, reason: "not-connected", message: "Backup skipped. Google Drive is disconnected." });
    }
    const now = new Date();
    const backup = await collectBackup(now);
    const gz = gzipSync(Buffer.from(JSON.stringify(backup), "utf8"));
    const enc = encryptBackup(gz, secret);
    const folder = { id: await ensureFeatureFolder("backups") };
    const fileName = backupFileName(now, "json.gz.enc");
    await uploadSmallFile({ name: fileName, parentId: folder.id, mimeType: "application/octet-stream", data: enc });

    let trashed = 0;
    try {
      const files = await listChildren(folder.id, { fields: "id,name,mimeType,size,modifiedTime" });
      for (const f of selectBackupsToDelete(files, BACKUP_KEEP)) {
        await trashFile(f.id);
        trashed++;
      }
    } catch {
      // Yukleme basarili; eski dosya temizligi bir sonraki sefere kalir.
    }
    return finish({
      ok: true,
      fileName,
      bytes: enc.length,
      tables: Object.keys(backup.tables).length,
      rows: countRows(backup),
      trashed,
    });
  } catch (err) {
    const message = err instanceof DriveError ? err.message : "Backup failed.";
    console.error("[backup] error:", err instanceof Error ? err.name : "error");
    return finish({ ok: false, reason: "error", message });
  }
}

export type LastBackup = { at: Date; ok: boolean; label: string; level: string } | null;

export async function getLastBackup(): Promise<LastBackup> {
  const row = await prisma.activityLog.findFirst({
    where: { action: "backup.drive" },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return null;
  return { at: row.createdAt, ok: row.level === "info", label: row.label, level: row.level };
}
