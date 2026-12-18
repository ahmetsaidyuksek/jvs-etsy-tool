"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activity/log";
import { logListingPush } from "@/lib/activity/events";
import { requireSession } from "@/lib/auth";
import { z } from "zod";
import { LOCK_GROUPS, listingInputSchema, type ListingInput } from "@/lib/listing-types";
import { relinkListings, type ApplyResult } from "@/lib/profiles/propagate-service";
import {
  setListingAdsEnabled,
  updateListing,
} from "@/lib/repositories/listings";
import { loadCopyTargets, copyListingToTarget, ListingCopyError, type CopyTargetOptions } from "@/lib/repositories/listing-copy";
import { libraryTagsForListings } from "@/lib/tags/service";
import { syncAllListingsFromEtsy, type SyncSummary } from "@/lib/sync/sync-all";
import { previewPushPlan, pushListingToEtsy } from "@/lib/sync/listings";
import { serverError, tr } from "@/lib/i18n/server-errors";
import type { PushPlan } from "@/lib/sync/push";

export type SaveResult =
  | { ok: true; id: string; pushed: boolean; pushError?: string }
  | { ok: false; error: string };

const idSchema = z.string().min(1).max(64);
export type SimpleResult = { ok: true } | { ok: false; error: string };

const messageOf = serverError;

async function parseListing(input: unknown): Promise<{ ok: true; data: ListingInput } | { ok: false; error: string }> {
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? (await tr("srv.invalidValues")) };
  }
  return { ok: true, data: parsed.data };
}

/** Etsy gonderimi basarisiz olsa bile yerel kayit korunur; hata mesaji dondurulur. */
async function tryPush(id: string): Promise<string | undefined> {
  try {
    await pushListingToEtsy(id);
    await logListingPush(id);
    return undefined;
  } catch (err) {
    const message = await messageOf(err, "srv.pushFailed");
    await logListingPush(id, message);
    return message;
  }
}

export async function updateListingAction(
  id: string,
  input: ListingInput,
  opts: { push: boolean },
): Promise<SaveResult> {
  await requireSession();
  const parsed = await parseListing(input);
  if (!parsed.ok) return parsed;
  try {
    const updated = await updateListing(id, parsed.data, { source: "manual" });
    if (!updated) return { ok: false, error: (await tr("srv.listingNotFound")) };
    const pushError = opts.push ? await tryPush(id) : undefined;
    revalidatePath("/listings");
    revalidatePath(`/listings/${id}`);
    return { ok: true, id, pushed: opts.push && !pushError, pushError };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.listingSaveFailed") };
  }
}

export type CopyTargetsResult = { ok: true; targets: CopyTargetOptions } | { ok: false; error: string };

/** "İlanı kopyala" penceresi için hedef seçenekleri (SKU'lar, profiller, dolu çiftler). */
export async function loadListingCopyTargetsAction(id: string): Promise<CopyTargetsResult> {
  await requireSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    const targets = await loadCopyTargets(parsed.data);
    return targets ? { ok: true, targets } : { ok: false, error: (await tr("srv.listingNotFound")) };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.optionsLoadFailed") };
  }
}

export type CopyListingActionResult = { ok: true; id: string; sku: string; imagesCopied: number; warnings: string[] } | { ok: false; error: string };

/** İlanı hedef tasarım (SKU) x profil için yeni bir yerel taslak olarak kopyalar. Etsy'ye hiçbir şey gitmez. */
export async function copyListingAction(id: string, skuId: string, profileId: string): Promise<CopyListingActionResult> {
  await requireSession();
  const parsed = z.object({ id: idSchema, skuId: idSchema, profileId: idSchema }).safeParse({ id, skuId, profileId });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    const res = await copyListingToTarget(parsed.data.id, { skuId: parsed.data.skuId, profileId: parsed.data.profileId });
    revalidatePath("/listings");
    await logActivity({
      action: "copy.listing",
      entityType: "listing",
      entityId: res.id,
      label: `Copied listing for ${res.sku}`,
      details: { code: res.sku, images: res.imagesCopied, from: parsed.data.id },
    });
    return { ok: true, ...res };
  } catch (err) {
    if (err instanceof ListingCopyError) return { ok: false, error: err.message };
    return { ok: false, error: await messageOf(err, "srv.copyFailed") };
  }
}

export type LibraryTagsResult = { ok: true; tags: string[] } | { ok: false; error: string };

/** Bir ilanın bölüm + profil etiket kütüphanesi (bölüm önce, tekrarsız, en fazla 13). Hiçbir şey kaydetmez. */
export async function getListingLibraryTagsAction(id: string): Promise<LibraryTagsResult> {
  await requireSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    const map = await libraryTagsForListings([parsed.data]);
    return { ok: true, tags: map.get(parsed.data) ?? [] };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.tagsReadFailed") };
  }
}

export async function pushListingAction(id: string): Promise<SimpleResult> {
  await requireSession();
  try {
    await pushListingToEtsy(id);
    await logListingPush(id);
    return { ok: true };
  } catch (err) {
    const message = await messageOf(err, "srv.pushFailed");
    await logListingPush(id, message);
    return { ok: false, error: message };
  } finally {
    revalidatePath("/listings");
    revalidatePath(`/listings/${id}`);
  }
}

export type PlanResult = { ok: true; plan: PushPlan } | { ok: false; error: string };

/** "Dry run": Etsy'ye ne gidecegini hesaplar (yazma yok; yalniz okuma ve Drive meta). Yazma kilidi acik olmasa da calisir. */
export async function previewPushPlanAction(id: string): Promise<PlanResult> {
  await requireSession();
  const parsed = z.string().min(1).max(64).safeParse(id);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    return { ok: true, plan: await previewPushPlan(parsed.data) };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.planFailed") };
  }
}

const relinkSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(1000),
  groups: z.array(z.enum(LOCK_GROUPS)).max(LOCK_GROUPS.length).optional(),
  applyNow: z.boolean(),
});

export type RelinkResult =
  | { ok: true; unlocked: number; applied: ApplyResult | null }
  | { ok: false; error: string };

/** "Profile geri bagla": secili ilanlarda elle duzenleme kilidini kaldirir; istenirse profil degerlerini hemen uygular. */
export async function relinkListingsAction(
  ids: string[],
  groups: ("pricing" | "media")[] | undefined,
  applyNow: boolean,
): Promise<RelinkResult> {
  await requireSession();
  const parsed = relinkSchema.safeParse({ ids, groups, applyNow });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    const res = await relinkListings(parsed.data.ids, parsed.data.groups, parsed.data.applyNow);
    await logActivity({
      action: "bulk.relink",
      entityType: "listing",
      label: `Relinked ${res.unlocked} listing${res.unlocked === 1 ? "" : "s"} to the profile`,
      details: { count: parsed.data.ids.length, updated: res.unlocked, applied: res.applied ? res.applied.updated : null },
    });
    revalidatePath("/listings");
    for (const id of parsed.data.ids.slice(0, 50)) revalidatePath(`/listings/${id}`);
    revalidatePath("/profiles/[id]", "page");
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.relinkFailed") };
  }
}

/** Etsy Ads takip anahtari: yalnizca yerel veri (Etsy'ye yazmaz); ice aktarilan ilanda da calisir. */
export async function setListingAdsAction(id: string, enabled: boolean): Promise<SimpleResult> {
  await requireSession();
  const parsed = z.object({ id: z.string().min(1).max(64), enabled: z.boolean() }).safeParse({ id, enabled });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    const ok = await setListingAdsEnabled(parsed.data.id, parsed.data.enabled);
    if (!ok) return { ok: false, error: (await tr("srv.listingNotFound")) };
    revalidatePath("/listings");
    revalidatePath(`/listings/${parsed.data.id}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.adsFailed") };
  }
}

export type SyncAllResult = { ok: true; summary: SyncSummary } | { ok: false; error: string };

/** "Tum listeleri senkron et": Etsy'den YALNIZ OKUR, yerel aynayi gunceller (bkz. sync-all.ts). */
export async function syncAllListingsAction(): Promise<SyncAllResult> {
  await requireSession();
  try {
    const summary = await syncAllListingsFromEtsy();
    await logActivity({
      action: "sync.listings",
      entityType: "listing",
      label: `Synced all listings from Etsy (${summary.created} new, ${summary.updated} updated)`,
      details: { created: summary.created, updated: summary.updated, unchanged: summary.unchanged, missing: summary.missing },
      level: summary.missing > 0 ? "warn" : "info",
    });
    revalidatePath("/listings");
    return { ok: true, summary };
  } catch (err) {
    return { ok: false, error: await messageOf(err, "srv.syncFailed") };
  }
}
