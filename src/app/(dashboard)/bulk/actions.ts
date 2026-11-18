"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import {
  errorSummary,
  normalizeRow,
  rowFromListing,
  rowToListingInput,
  validateRows,
  type BulkRow,
} from "@/lib/bulk/columns";
import { MAX_IMPORT_BYTES, parseImportBuffer } from "@/lib/bulk/parse-file";
import { listingInputSchema, type LockGroup, type SyncStatus } from "@/lib/listing-types";
import {
  createListing,
  deleteListings,
  findListingIdsBySkus,
  updateListing,
} from "@/lib/repositories/listings";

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

const saveItemsSchema = z
  .array(
    z.object({
      clientKey: z.string().min(1).max(64),
      id: z.string().min(1).max(64).nullable(),
      row: z.record(z.string(), z.string().max(20000)),
    }),
  )
  .max(100);

export type SaveRowItem = { clientKey: string; id: string | null; row: BulkRow };

export type SaveRowResult = {
  clientKey: string;
  ok: boolean;
  id?: string;
  error?: string;
  /** Sunucunun normalleştirdiği değerler (etiketler küçük harf vb.) */
  row?: BulkRow;
  syncStatus?: SyncStatus;
  syncError?: string | null;
  /** Elle duzenleme kilitleri (profil degisikliklerinden korunan gruplar) */
  lockedGroups?: LockGroup[];
  created?: boolean;
};

export type SaveBulkResult = { ok: true; results: SaveRowResult[] } | { ok: false; error: string };

/**
 * Satırları kaydeder. Eşleştirme: satır kimliği (id) varsa o ilan güncellenir; yoksa SKU eşleşen
 * ilan güncellenir; hiçbiri yoksa yeni ilan oluşturulur. Her satır bağımsızdır; biri hata verse
 * diğerleri kaydedilir.
 */
export async function saveBulkRowsAction(items: SaveRowItem[]): Promise<SaveBulkResult> {
  await requireSession();
  const parsedItems = saveItemsSchema.safeParse(items);
  if (!parsedItems.success) return { ok: false, error: "Geçersiz istek (bir seferde en fazla 100 satır)." };

  try {
    const list = parsedItems.data.map((i) => ({ ...i, row: normalizeRow(i.row) }));
    const rowErrors = validateRows(list.map((i) => i.row));
    const skuMatches = await findListingIdsBySkus(list.map((i) => i.row.sku.trim()));
    const batchIds = new Set(list.map((i) => i.id).filter((x): x is string => Boolean(x)));
    const claimed = new Set<string>(); // aynı ilanı iki satır güncellemesin

    const results: SaveRowResult[] = [];
    for (let idx = 0; idx < list.length; idx++) {
      const item = list[idx];
      const errors = rowErrors[idx];
      if (Object.keys(errors).length > 0) {
        results.push({ clientKey: item.clientKey, ok: false, error: errorSummary(errors).split("\n")[0] });
        continue;
      }
      const parsed = listingInputSchema.safeParse(rowToListingInput(item.row));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const where = issue?.path.length ? ` (${issue.path.join(".")})` : "";
        results.push({ clientKey: item.clientKey, ok: false, error: `${issue?.message ?? "Geçersiz değerler"}${where}` });
        continue;
      }

      try {
        const sku = item.row.sku.trim();
        const sameSku = skuMatches.get(sku) ?? [];
        let targetId = item.id;
        if (targetId) {
          const other = sameSku.find((x) => x !== targetId && !batchIds.has(x));
          if (other) {
            results.push({ clientKey: item.clientKey, ok: false, error: "Bu SKU başka bir ilanda kullanılıyor." });
            continue;
          }
        } else {
          targetId = sameSku.find((x) => !claimed.has(x)) ?? null;
        }

        if (targetId) {
          claimed.add(targetId);
          const dto = await updateListing(targetId, parsed.data, { source: "manual" });
          if (dto) {
            results.push({
              clientKey: item.clientKey,
              ok: true,
              id: dto.id,
              row: rowFromListing(dto),
              syncStatus: dto.syncStatus,
              syncError: dto.syncError,
              lockedGroups: dto.lockedGroups,
              created: false,
            });
            continue;
          }
          if (item.id) {
            results.push({ clientKey: item.clientKey, ok: false, error: "İlan bulunamadı (başka yerde silinmiş olabilir)." });
            continue;
          }
          // SKU eşleşmesi arada silinmişse yeni ilan olarak oluştur
        }
        const dto = await createListing(parsed.data);
        claimed.add(dto.id);
        results.push({
          clientKey: item.clientKey,
          ok: true,
          id: dto.id,
          row: rowFromListing(dto),
          syncStatus: dto.syncStatus,
          syncError: dto.syncError,
          lockedGroups: dto.lockedGroups,
          created: true,
        });
      } catch (err) {
        results.push({ clientKey: item.clientKey, ok: false, error: messageOf(err, "Kaydedilemedi.") });
      }
    }
    revalidatePath("/listings");
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Kaydedilemedi.") };
  }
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
