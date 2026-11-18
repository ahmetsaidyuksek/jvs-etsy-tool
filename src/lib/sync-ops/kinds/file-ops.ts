import "server-only";
import { DriveError, findChildFolderByName, getFile, moveFile } from "@/lib/drive";
import type { SyncResult } from "../types";
import { opsOf } from "./files-plan";

type OpItem = { label: string; payload?: Record<string, string | null> };

/** Prisma yabanci anahtar (Restrict) hatalarini Turkce acikla; digerlerini kisalt. */
export function opErrorMessage(err: unknown): string {
  const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "";
  if (code === "P2003" || code === "P2014") return "Bu kayda bağlı başka kayıtlar olduğu için silinemedi.";
  if (code === "P2025") return "Kayıt zaten yok.";
  return err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata";
}

/** Plan ogelerindeki islemleri (delete/restore/rename/move) sirayla uygular; hata ogeyi basarisiz sayar. */
export async function applyFileOps(
  items: OpItem[],
  handlers: {
    /** Drive'da hala yok: kaydi siler; uyari metinleri dondurebilir */
    delete(dbId: string): Promise<string[] | void>;
    restore(dbId: string): Promise<void>;
    move(dbId: string): Promise<void>;
    rename?(dbId: string): Promise<void>;
  },
): Promise<SyncResult> {
  const res: SyncResult = { applied: 0, failed: [], warnings: [] };
  for (const it of items) {
    const dbId = it.payload?.dbId ?? "";
    const ops = opsOf(it.payload);
    try {
      if (ops.has("delete")) {
        const w = await handlers.delete(dbId);
        if (w) res.warnings.push(...w);
        res.applied++;
        continue;
      }
      if (ops.has("restore")) await handlers.restore(dbId);
      if (ops.has("rename") && handlers.rename) await handlers.rename(dbId);
      if (ops.has("move")) await handlers.move(dbId);
      res.applied++;
    } catch (err) {
      res.failed.push({ label: it.label, error: opErrorMessage(err) });
    }
  }
  return res;
}

/** Dosyayi (Drive'daki mevcut ust klasorunden) beklenen klasore tasir. */
export async function moveBackTo(driveFileId: string, folderId: string): Promise<void> {
  const f = await getFile(driveFileId, "id,parents");
  const old = f.parents?.[0];
  if (!old) throw new Error("Dosyanın mevcut klasörü bilinmiyor; taşınamadı.");
  try {
    await moveFile(driveFileId, folderId, old);
  } catch (err) {
    throw new Error(err instanceof DriveError ? err.message : "Dosya taşınamadı.");
  }
}

/** Salt okunur: profil klasoru altindaki alt klasor (yoksa/bulunamazsa null; klasor denetimi atlanir). */
export async function subfolderId(parentFolderId: string | null, name: string): Promise<string | null> {
  if (!parentFolderId) return null;
  try {
    return (await findChildFolderByName(parentFolderId, name))?.id ?? null;
  } catch {
    return null;
  }
}
