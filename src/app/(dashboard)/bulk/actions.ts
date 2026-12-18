"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { rowFromListing, type BulkRow } from "@/lib/bulk/columns";
import { MAX_IMPORT_BYTES, parseImportBuffer } from "@/lib/bulk/parse-file";
import { saveBulkRows, type SaveBulkResult, type SaveRowItem } from "@/lib/bulk/save";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import type { Option, TaxonomyOption } from "@/lib/etsy/options";
import type { ListingOrigin, LockGroup, SyncStatus } from "@/lib/listing-types";
import { findListingIdsBySkus, listListingsFull, setListingAdsEnabled } from "@/lib/repositories/listings";
import { libraryTagsForListings } from "@/lib/tags/service";
import { isConfirmed } from "@/lib/trash/confirm";
import { deleteToTrash, previewDelete } from "@/lib/trash/service";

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
    if (!(file instanceof File)) return { ok: false, error: "No file selected." };
    if (file.size === 0) return { ok: false, error: "The file is empty." };
    if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "The file must be 5 MB or smaller." };

    const parsed = await parseImportBuffer(file.name, Buffer.from(await file.arrayBuffer()));
    if (!parsed.ok) return parsed;

    const skus = parsed.rows.map((r) => r.sku.trim()).filter(Boolean);
    const matches = await findListingIdsBySkus(skus);
    return { ok: true, rows: parsed.rows, warnings: parsed.warnings, existingSkus: [...matches.keys()] };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not read the file.") };
  }
}

// --- Kaydet ---------------------------------------------------------------------

export type { SaveRowItem, SaveRowResult, SaveBulkResult } from "@/lib/bulk/save";

/** Satırları kaydeder (mantık: src/lib/bulk/save.ts). Mağazadan içe aktarılan ilanlar salt okunurdur; atlanır. */
export async function saveBulkRowsAction(items: SaveRowItem[]): Promise<SaveBulkResult> {
  await requireSession();
  const res = await saveBulkRows(items);
  if (res.ok) {
    const created = res.results.filter((r) => r.ok && r.created).length;
    const updated = res.results.filter((r) => r.ok && !r.created).length;
    const failed = res.results.filter((r) => !r.ok).length;
    if (created + updated + failed > 0) {
      await logActivity({
        action: "bulk.save",
        entityType: "listing",
        label: `Bulk edit completed with ${updated} updated, ${created} created${failed ? `, ${failed} failed` : ""}`,
        details: { count: items.length, updated, created, failed },
        level: failed > 0 ? "warn" : "info",
      });
    }
    revalidatePath("/listings");
  }
  return res;
}

// --- Ads (yalnizca yerel takip; Etsy'ye gitmez, iceri aktarilan ilanda da calisir) ---------

export async function setBulkAdsAction(ids: string[], enabled: boolean): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  await requireSession();
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success || typeof enabled !== "boolean") return { ok: false, error: "Invalid request." };
  try {
    let updated = 0;
    for (const id of parsed.data) if (await setListingAdsEnabled(id, enabled)) updated++;
    await logActivity({
      action: "bulk.ads",
      entityType: "listing",
      label: `${enabled ? "Enabled" : "Disabled"} Etsy Ads tracking for ${updated} listing${updated === 1 ? "" : "s"}`,
      details: { count: parsed.data.length, updated },
    });
    revalidatePath("/listings");
    return { ok: true, updated };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not update Etsy Ads.") };
  }
}

// --- Etiket kutuphanesi ---------------------------------------------------------------

/** Secili ilanlarin bolum + profil etiket kutuphanesi (kimlik -> etiketler). Hicbir sey kaydetmez; ekleme tabloda yapilir. */
export async function getBulkLibraryTagsAction(ids: string[]): Promise<{ ok: true; tags: Record<string, string[]> } | { ok: false; error: string }> {
  await requireSession();
  const parsed = z.array(z.string().min(1).max(64)).min(1).max(1000).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    const map = await libraryTagsForListings(parsed.data);
    return { ok: true, tags: Object.fromEntries(map) };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not read the tag library.") };
  }
}

// --- Sil ------------------------------------------------------------------------

const idsSchema = z.array(z.string().min(1).max(64)).min(1).max(1000);

/**
 * Yerel kayıtları Silinenler'e taşıyarak siler (Etsy'deki ilanlara dokunmaz; 10+ ilanda onay metni sunucuda da doğrulanır).
 */
export async function deleteBulkListingsAction(
  ids: string[],
  confirmText?: string,
): Promise<{ ok: true; deleted: number } | { ok: false; error: string }> {
  await requireSession();
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    const request = { kind: "listing" as const, ids: parsed.data };
    const preview = await previewDelete(request);
    if (!isConfirmed(preview.confirm, confirmText ?? "")) return { ok: false, error: "The confirmation text did not match. Nothing was deleted." };
    const out = await deleteToTrash(request, { deleteEtsyDrafts: false });
    revalidatePath("/listings");
    revalidatePath("/silinenler");
    return { ok: true, deleted: out.counts.listings + out.counts.importedRemoved };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not delete the listings.") };
  }
}

// --- Liste gorunumunden toplu islemler ---------------------------------------------------

export type LoadedBulkRow = {
  id: string;
  values: BulkRow;
  origin: ListingOrigin;
  sync: SyncStatus;
  syncError: string | null;
  locks: LockGroup[];
  profileId: string | null;
};

/** Secili ilanlarin tablo degerleri (liste gorunumunde toplu degisiklik / gonderim icin). Hicbir sey yazmaz. */
export async function loadBulkRowsAction(
  ids: string[],
): Promise<{ ok: true; rows: LoadedBulkRow[] } | { ok: false; error: string }> {
  await requireSession();
  const parsed = z.array(z.string().min(1).max(64)).min(1).max(1000).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    const listings = await listListingsFull({ ids: parsed.data, take: 1000 });
    return {
      ok: true,
      rows: listings.map((l) => ({
        id: l.id,
        values: rowFromListing(l),
        origin: l.origin,
        sync: l.syncStatus,
        syncError: l.syncError,
        locks: l.lockedGroups,
        profileId: l.profileId,
      })),
    };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not read the listings.") };
  }
}

export type BulkOptionsResult = {
  shipping: Option[];
  returns: Option[];
  taxonomy: TaxonomyOption[];
  error: string | null;
};

/** Kargo / iade / kategori seçenekleri (liste görünümünde Toplu Değişiklik penceresi açılırken yüklenir). */
export async function loadBulkOptionsAction(): Promise<BulkOptionsResult> {
  await requireSession();
  const o = await loadEtsyOptions();
  return { shipping: o.shippingProfiles, returns: o.returnPolicies, taxonomy: o.taxonomy, error: o.error };
}
