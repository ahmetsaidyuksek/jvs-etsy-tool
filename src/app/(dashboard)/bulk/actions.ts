"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import type { BulkRow } from "@/lib/bulk/columns";
import { MAX_IMPORT_BYTES, parseImportBuffer } from "@/lib/bulk/parse-file";
import { saveBulkRows, type SaveBulkResult, type SaveRowItem } from "@/lib/bulk/save";
import { deleteListings, findListingIdsBySkus } from "@/lib/repositories/listings";

export type ParseImportResult =
  | { ok: true; rows: BulkRow[]; warnings: string[]; existingSkus: string[] }
  | { ok: false; error: string };

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

/** .xlsx / .csv dosyasını okur; veritabanında zaten bulunan SKU'ları da bildirir. */
export async function parseImportFileAction(formData: FormData): Promise<ParseImportResult> {
  await requireSession();
  try {
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, error: "Dosya seçilmedi." };
    if (file.size === 0) return { ok: false, error: "Dosya boş." };
    if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "Dosya 5 MB'den büyük olamaz." };

    const parsed = await parseImportBuffer(file.name, Buffer.from(await file.arrayBuffer()));
    if (!parsed.ok) return parsed;

    const skus = parsed.rows.map((r) => r.sku.trim()).filter(Boolean);
    const matches = await findListingIdsBySkus(skus);
    return { ok: true, rows: parsed.rows, warnings: parsed.warnings, existingSkus: [...matches.keys()] };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Dosya okunamadı.") };
  }
}

// --- Kaydet ---------------------------------------------------------------------

export type { SaveRowItem, SaveRowResult, SaveBulkResult } from "@/lib/bulk/save";

/** Satırları kaydeder (mantık: src/lib/bulk/save.ts). Mağazadan içe aktarılan ilanlar salt okunurdur; atlanır. */
export async function saveBulkRowsAction(items: SaveRowItem[]): Promise<SaveBulkResult> {
  await requireSession();
  const res = await saveBulkRows(items);
  if (res.ok) revalidatePath("/listings");
  return res;
}

// --- Sil ------------------------------------------------------------------------

const idsSchema = z.array(z.string().min(1).max(64)).min(1).max(1000);

/** Yerel kayıtları siler (Etsy'deki ilanlara dokunmaz). */
export async function deleteBulkListingsAction(
  ids: string[],
): Promise<{ ok: true; deleted: number } | { ok: false; error: string }> {
  await requireSession();
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const deleted = await deleteListings(parsed.data);
    revalidatePath("/listings");
    return { ok: true, deleted };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İlanlar silinemedi.") };
  }
}
