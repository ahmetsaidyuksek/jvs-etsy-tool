"use server";

import { revalidatePath } from "next/cache";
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
import type { PushPlan } from "@/lib/sync/push";

export type SaveResult =
  | { ok: true; id: string; pushed: boolean; pushError?: string }
  | { ok: false; error: string };

const idSchema = z.string().min(1).max(64);
export type SimpleResult = { ok: true } | { ok: false; error: string };

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

function parseListing(input: unknown): { ok: true; data: ListingInput } | { ok: false; error: string } {
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değerler" };
  }
  return { ok: true, data: parsed.data };
}

/** Etsy gonderimi basarisiz olsa bile yerel kayit korunur; hata mesaji dondurulur. */
async function tryPush(id: string): Promise<string | undefined> {
  try {
    await pushListingToEtsy(id);
    return undefined;
  } catch (err) {
    return messageOf(err, "Etsy'ye gönderilemedi.");
  }
}

export async function updateListingAction(
  id: string,
  input: ListingInput,
  opts: { push: boolean },
): Promise<SaveResult> {
  await requireSession();
  const parsed = parseListing(input);
  if (!parsed.ok) return parsed;
  try {
    const updated = await updateListing(id, parsed.data, { source: "manual" });
    if (!updated) return { ok: false, error: "İlan bulunamadı." };
    const pushError = opts.push ? await tryPush(id) : undefined;
    revalidatePath("/listings");
    revalidatePath(`/listings/${id}`);
    return { ok: true, id, pushed: opts.push && !pushError, pushError };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İlan kaydedilemedi.") };
  }
}

export type CopyTargetsResult = { ok: true; targets: CopyTargetOptions } | { ok: false; error: string };

/** "İlanı kopyala" penceresi için hedef seçenekleri (SKU'lar, profiller, dolu çiftler). */
export async function loadListingCopyTargetsAction(id: string): Promise<CopyTargetsResult> {
  await requireSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const targets = await loadCopyTargets(parsed.data);
    return targets ? { ok: true, targets } : { ok: false, error: "İlan bulunamadı." };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Seçenekler yüklenemedi.") };
  }
}

export type CopyListingActionResult = { ok: true; id: string; sku: string; imagesCopied: number; warnings: string[] } | { ok: false; error: string };

/** İlanı hedef tasarım (SKU) x profil için yeni bir yerel taslak olarak kopyalar. Etsy'ye hiçbir şey gitmez. */
export async function copyListingAction(id: string, skuId: string, profileId: string): Promise<CopyListingActionResult> {
  await requireSession();
  const parsed = z.object({ id: idSchema, skuId: idSchema, profileId: idSchema }).safeParse({ id, skuId, profileId });
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const res = await copyListingToTarget(parsed.data.id, { skuId: parsed.data.skuId, profileId: parsed.data.profileId });
    revalidatePath("/listings");
    revalidatePath("/bulk");
    return { ok: true, ...res };
  } catch (err) {
    if (err instanceof ListingCopyError) return { ok: false, error: err.message };
    return { ok: false, error: messageOf(err, "İlan kopyalanamadı.") };
  }
}

export type LibraryTagsResult = { ok: true; tags: string[] } | { ok: false; error: string };

/** Bir ilanın bölüm + profil etiket kütüphanesi (bölüm önce, tekrarsız, en fazla 13). Hiçbir şey kaydetmez. */
export async function getListingLibraryTagsAction(id: string): Promise<LibraryTagsResult> {
  await requireSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const map = await libraryTagsForListings([parsed.data]);
    return { ok: true, tags: map.get(parsed.data) ?? [] };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Etiketler okunamadı.") };
  }
}

export async function pushListingAction(id: string): Promise<SimpleResult> {
  await requireSession();
  try {
    await pushListingToEtsy(id);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Etsy'ye gönderilemedi.") };
  } finally {
    revalidatePath("/listings");
    revalidatePath(`/listings/${id}`);
  }
}

export type PlanResult = { ok: true; plan: PushPlan } | { ok: false; error: string };

/** "Deneme": Etsy'ye ne gidecegini hesaplar (yazma yok; yalniz okuma ve Drive meta). Yazma kilidi acik olmasa da calisir. */
export async function previewPushPlanAction(id: string): Promise<PlanResult> {
  await requireSession();
  const parsed = z.string().min(1).max(64).safeParse(id);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    return { ok: true, plan: await previewPushPlan(parsed.data) };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Deneme hesaplanamadı.") };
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
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const res = await relinkListings(parsed.data.ids, parsed.data.groups, parsed.data.applyNow);
    revalidatePath("/listings");
    for (const id of parsed.data.ids.slice(0, 50)) revalidatePath(`/listings/${id}`);
    revalidatePath("/bulk");
    revalidatePath("/profiles/[id]", "page");
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Profile geri bağlanamadı.") };
  }
}

/** Etsy Ads takip anahtari: yalnizca yerel veri (Etsy'ye yazmaz); ice aktarilan ilanda da calisir. */
export async function setListingAdsAction(id: string, enabled: boolean): Promise<SimpleResult> {
  await requireSession();
  const parsed = z.object({ id: z.string().min(1).max(64), enabled: z.boolean() }).safeParse({ id, enabled });
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const ok = await setListingAdsEnabled(parsed.data.id, parsed.data.enabled);
    if (!ok) return { ok: false, error: "İlan bulunamadı." };
    revalidatePath("/listings");
    revalidatePath(`/listings/${parsed.data.id}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Ads durumu kaydedilemedi.") };
  }
}

export type SyncAllResult = { ok: true; summary: SyncSummary } | { ok: false; error: string };

/** "Tum listeleri senkron et": Etsy'den YALNIZ OKUR, yerel aynayi gunceller (bkz. sync-all.ts). */
export async function syncAllListingsAction(): Promise<SyncAllResult> {
  await requireSession();
  try {
    const summary = await syncAllListingsFromEtsy();
    revalidatePath("/listings");
    return { ok: true, summary };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Senkron başarısız.") };
  }
}
