import "server-only";
import { DriveError, getConnectionInfo, getFile } from "@/lib/drive";
import { SyncOpError } from "../define";
import type { RemoteFileState } from "./files-plan";

const CONCURRENCY = 6;

export async function assertDriveConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new SyncOpError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
}

/** Dosya durumlarini 6 es zamanli GET ile okur (yalnizca okuma). */
export async function lookupFiles(ids: string[]): Promise<Record<string, RemoteFileState>> {
  const out: Record<string, RemoteFileState> = {};
  const queue = [...new Set(ids)];
  async function worker() {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        const f = await getFile(id, "id,name,trashed,parents");
        out[id] = { name: f.name, trashed: Boolean(f.trashed), parents: f.parents };
      } catch (err) {
        if (err instanceof DriveError && err.status === 404) out[id] = "missing";
        else out[id] = { error: err instanceof Error ? err.message.slice(0, 100) : "hata" };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return out;
}
