import "server-only";
import { notify } from "@/lib/notifications/service";
import { ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { gzipSync } from "node:zlib";
import { logActivity } from "@/lib/activity/log";
import {
  DriveError,
  downloadFile,
  getConnectionInfo,
  listChildren,
  renameFile,
  trashFile,
  uploadSmallFile,
} from "@/lib/drive";
import { encryptBackup } from "./crypto";
import {
  BACKUP_KEEP,
  MAX_BACKUP_JSON_BYTES,
  backupFileName,
  selectBackupsToDelete,
  type BackupFile,
} from "./format";

import { collectBackup } from "./snapshot";
export { collectBackup };

export type DriveBackupResult =
  | { ok: true; fileName: string; bytes: number; tables: number; rows: number; trashed: number; omittedSettings: number }
  | { ok: false; reason: "not-connected" | "no-secret" | "error"; message: string };

function countRows(b: BackupFile): number {
  return Object.values(b.tables).reduce((n, t) => n + t.rows.length, 0);
}

/** Yedegi gzip + AES-256-GCM ile Drive'daki "Backups" klasorune yukler; son 8'i tutar. Asla atmaz. */
export async function runDriveBackup(): Promise<DriveBackupResult> {
  const finish = async (r: DriveBackupResult): Promise<DriveBackupResult> => {
    if (r.ok) {
      await logActivity({
        action: "backup.drive",
        entityType: "backup",
        label: `Backed up to Drive: ${r.fileName}`,
        level: r.omittedSettings ? "warn" : "info",
        details: { trigger: "cron", bytes: r.bytes, tables: r.tables, rows: r.rows, trashed: r.trashed, omittedSettings: r.omittedSettings },
      });
    } else {
      await logActivity({
        action: "backup.drive",
        entityType: "backup",
        label: `Drive backup failed: ${r.message}`,
        details: { trigger: "cron", reason: r.reason },
        level: r.reason === "error" ? "error" : "warn",
      });
      if (r.reason === "error") await notify({ kind: "backupFailed", vars: { message: r.message.slice(0, 160) }, href: "/settings#sync", dedupeKey: `backupFailed:${new Date().toISOString().slice(0, 10)}` });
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
    const json = Buffer.from(JSON.stringify(backup), "utf8");
    if (json.length > MAX_BACKUP_JSON_BYTES) throw new Error("Backup exceeds recovery limit");
    const gz = gzipSync(json);
    const enc = encryptBackup(gz, secret);
    const folder = { id: await ensureFeatureFolder("backups") };
    const fileName = backupFileName(now, backup.scope);
    const uploaded = await uploadSmallFile({
      name: `pending-${fileName}`, parentId: folder.id, mimeType: "application/octet-stream", data: enc,
    });
    // Never rotate old files on an incomplete upload.
    const copy = await downloadFile(uploaded.id, enc.length);
    if (!copy.body.equals(enc)) throw new Error("Drive backup verification failed");
    const verified = await renameFile(uploaded.id, fileName);
    if (verified.id !== uploaded.id || verified.name !== fileName) throw new Error("Drive backup rename failed");

    let trashed = 0;
    try {
      const files = await listChildren(folder.id, { fields: "id,name,mimeType,size,modifiedTime" });
      const candidates = files.filter(f => f.mimeType === "application/octet-stream");
      for (const f of selectBackupsToDelete(candidates, backup.scope, BACKUP_KEEP)) {
        if (f.id === uploaded.id) continue;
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
      omittedSettings: backup.omittedSettings,
      trashed,
    });
  } catch (err) {
    const message = err instanceof DriveError ? err.message : "Backup failed.";
    console.error("[backup] error:", err instanceof Error ? err.name : "error");
    return finish({ ok: false, reason: "error", message });
  }
}
