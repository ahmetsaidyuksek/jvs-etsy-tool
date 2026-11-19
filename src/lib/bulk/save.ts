import "server-only";
import { z } from "zod";
import {
  errorSummary,
  normalizeRow,
  parseBool,
  rowFromListing,
  rowToListingInput,
  validateRows,
  type BulkRow,
} from "@/lib/bulk/columns";
import { computeReadiness } from "@/lib/readiness/load";
import type { ReadinessResult } from "@/lib/readiness/check";
import type { ListingDTO } from "@/lib/listing-types";
import { listingInputSchema, type LockGroup, type SyncStatus } from "@/lib/listing-types";
import {
  createListing,
  findListingIdsBySkus,
  getListing,
  getListingOrigins,
  setListingAdsEnabled,
  updateListing,
} from "@/lib/repositories/listings";

export const IMPORTED_ROW_MESSAGE = "Mağazadan içe aktarılan ilan salt okunurdur; kaydedilmedi.";
const IMPORTED_SKU_MESSAGE = "Bu SKU mağazadan içe aktarılan (salt okunur) bir ilanda kullanılıyor; kaydedilmedi.";

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

function sameExceptAds(a: BulkRow, b: BulkRow): boolean {
  return (Object.keys(a) as (keyof BulkRow)[]).every((k) => k === "ads" || a[k].trim() === b[k].trim());
}

// --- Kaydet ---------------------------------------------------------------------

export const saveItemsSchema = z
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
  /** "Yayina hazirlik" ozeti (kayit sonrasi hal) */
  readiness?: ReadinessResult;
};

export type SaveBulkResult = { ok: true; results: SaveRowResult[] } | { ok: false; error: string };

/**
 * Satırları kaydeder. Eşleştirme: satır kimliği (id) varsa o ilan güncellenir; yoksa SKU eşleşen
 * ilan güncellenir; hiçbiri yoksa yeni ilan oluşturulur. Her satır bağımsızdır; biri hata verse
 * diğerleri kaydedilir.
 */
export async function saveBulkRows(items: SaveRowItem[]): Promise<SaveBulkResult> {
  const parsedItems = saveItemsSchema.safeParse(items);
  if (!parsedItems.success) return { ok: false, error: "Geçersiz istek (bir seferde en fazla 100 satır)." };

  try {
    const list = parsedItems.data.map((i) => ({ ...i, row: normalizeRow(i.row) }));
    const rowErrors = validateRows(list.map((i) => i.row));
    const skuMatches = await findListingIdsBySkus(list.map((i) => i.row.sku.trim()));
    const batchIds = new Set(list.map((i) => i.id).filter((x): x is string => Boolean(x)));
    // Magazadan iceri aktarilan ilanlar salt okunurdur: bu satirlar hicbir kosulda kaydedilmez.
    const origins = await getListingOrigins([...batchIds, ...[...skuMatches.values()].flat()]);
    const isImported = (id: string | null | undefined) => Boolean(id && origins.get(id) === "imported");
    const claimed = new Set<string>(); // aynı ilanı iki satır güncellemesin

    const results: SaveRowResult[] = [];
    const dtos = new Map<string, ListingDTO>();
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
        if (isImported(targetId)) {
          results.push({ clientKey: item.clientKey, ok: false, error: IMPORTED_ROW_MESSAGE });
          continue;
        }
        if (targetId) {
          const other = sameSku.find((x) => x !== targetId && !batchIds.has(x));
          if (other) {
            results.push({ clientKey: item.clientKey, ok: false, error: "Bu SKU başka bir ilanda kullanılıyor." });
            continue;
          }
        } else {
          if (sameSku.some(isImported)) {
            results.push({ clientKey: item.clientKey, ok: false, error: IMPORTED_SKU_MESSAGE });
            continue;
          }
          targetId = sameSku.find((x) => !claimed.has(x)) ?? null;
        }

        // Ads yalnizca yerel takip alanidir (Etsy'ye gitmez): ayri yazilir; yalniz Ads degistiyse ilan "gonderilmeli" olmaz.
        const ads = parseBool(item.row.ads) ?? undefined;
        if (targetId) {
          claimed.add(targetId);
          const before = ads === undefined ? null : await getListing(targetId);
          const onlyAds = before !== null && sameExceptAds(rowFromListing(before), item.row);
          const dto = onlyAds ? before : await updateListing(targetId, parsed.data, { source: "manual" });
          if (dto && ads !== undefined && ads !== dto.adsEnabled) {
            await setListingAdsEnabled(dto.id, ads);
            dto.adsEnabled = ads;
          }
          if (dto) {
            dtos.set(dto.id, dto);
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
        if (ads !== undefined && ads !== dto.adsEnabled) {
          await setListingAdsEnabled(dto.id, ads);
          dto.adsEnabled = ads;
        }
        claimed.add(dto.id);
        dtos.set(dto.id, dto);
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
    // "Yayina hazirlik": kaydedilen ilanlar icin tek toplu hesap
    if (dtos.size > 0) {
      const ready = await computeReadiness([...dtos.values()]);
      for (const r of results) if (r.ok && r.id) r.readiness = ready.get(r.id);
    }
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Kaydedilemedi.") };
  }
}

