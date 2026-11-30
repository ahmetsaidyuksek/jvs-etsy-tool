import "server-only";
import { listingModelPhotos } from "@/lib/brand-catalog/media";
import { parseIdList, profileModelIds } from "@/lib/brand-catalog/multi-profile";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import {
  listingImageThumbUrl,
  normalizePriceMatrix,
  parsePriceMatrix,
  parsePriceVaryOn,
  type LockGroup,
  type SyncStatus,
} from "@/lib/listing-types";
import type { ProfileDTO } from "@/lib/profiles/types";
import {
  LOCK_GROUPS,
  parseLockedGroups,
  planProfile,
  serializeLockedGroups,
  type ListingPlan,
  type PropagationListing,
  type PropagationMedia,
  type PropagationSummary,
} from "@/lib/profiles/propagate";
import { getProfile } from "@/lib/repositories/profiles";

/** Bir islemde (transaction) guncellenen en fazla ilan sayisi. */
export const APPLY_BATCH_SIZE = 50;
const TX_OPTIONS = { timeout: 120_000, maxWait: 20_000 } as const;

// --- Yukleme -----------------------------------------------------------------------------------

const listingInclude = {
  skuRef: { select: { code: true, inkTone: true } },
  images: { orderBy: { rank: "asc" } },
  variations: { orderBy: [{ position: "asc" }, { id: "asc" }] },
} satisfies Prisma.ListingInclude;

type Row = Prisma.ListingGetPayload<{ include: typeof listingInclude }>;
type Db = Prisma.TransactionClient;

type Loaded = { listing: PropagationListing; syncStatus: SyncStatus; state: string };

function toLoaded(row: Row): Loaded {
  return {
    syncStatus: row.syncStatus as SyncStatus,
    state: row.state,
    listing: {
      id: row.id,
      label: row.skuRef?.code ?? row.sku ?? row.title,
      inkTone: row.skuRef?.inkTone ?? "any",
      price: row.price,
      variations: row.variations.map((v) => ({
        propertyName: v.propertyName,
        value: v.value,
        price: v.price,
        quantity: v.quantity,
        sku: v.sku,
        isEnabled: v.isEnabled,
      })),
      priceMatrix: parsePriceMatrix(row.priceMatrix),
      priceVaryOn: parsePriceVaryOn(row.priceVaryOn),
      images: row.images.map((i) => ({ id: i.id, url: i.url, driveFileId: i.driveFileId, source: i.source, rank: i.rank })),
      videoDriveFileId: row.videoDriveFileId,
      lockedGroups: parseLockedGroups(row.lockedGroups),
    },
  };
}

async function loadLinked(db: Pick<Db, "listing">, where: Prisma.ListingWhereInput): Promise<Loaded[]> {
  const rows = await db.listing.findMany({ where, include: listingInclude, orderBy: { createdAt: "asc" } });
  return rows.map(toLoaded);
}

/** Profilin guncel medyasi: yalnizca Drive'a yuklenmis dosyalar (mockup motoruyla ayni kural). */
export async function loadPropagationMedia(profileId: string): Promise<PropagationMedia | null> {
  const row = await prisma.listingProfile.findUnique({
    where: { id: profileId },
    select: {
      fixedPhotosPosition: true,
      catalogStyle: true,
      catalogModels: true,
      modelMediaOff: true,
      media: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!row) return null;
  const uploaded = row.media.filter((m) => m.status === "uploaded" && m.driveFileId);
  const modelPhotos = await listingModelPhotos(profileModelIds(row), parseIdList(row.modelMediaOff));
  return {
    position: row.fixedPhotosPosition === "before" ? "before" : "after",
    photoDriveIds: [...uploaded.filter((m) => m.kind === "photo").map((m) => m.driveFileId!), ...modelPhotos.map((p) => p.driveFileId)],
    videoDriveFileId: uploaded.find((m) => m.kind === "video")?.driveFileId ?? null,
  };
}

// --- Onizleme ------------------------------------------------------------------------------------

export type PreviewGroupLines = { group: LockGroup; label: string; lines: string[] };

export type PreviewItem = {
  listingId: string;
  label: string;
  syncStatus: SyncStatus;
  /** Uygulanacak degisiklikler */
  changes: PreviewGroupLines[];
  /** Kilitli oldugu icin atlanacak farklar */
  locked: PreviewGroupLines[];
  /** Uygulanamayan farklar (neden) */
  blocked: string[];
};

export type PropagationPreview = {
  summary: PropagationSummary;
  /** Yalnizca degisecek, atlanacak ya da engellenen ilanlar */
  items: PreviewItem[];
};

const GROUP_TITLES: Record<LockGroup, string> = { pricing: "Fiyat / beden-renk", media: "Görseller" };

function groupLines(plan: ListingPlan, kind: "apply" | "locked"): PreviewGroupLines[] {
  const out: PreviewGroupLines[] = [];
  const groups = [
    { group: "pricing" as const, p: plan.pricing, lines: plan.pricing.diff.lines },
    { group: "media" as const, p: plan.media, lines: plan.media.diff.lines },
  ];
  for (const g of groups) {
    const hit = kind === "apply" ? g.p.apply : g.p.skippedLocked;
    if (hit) out.push({ group: g.group, label: GROUP_TITLES[g.group], lines: g.lines });
  }
  return out;
}

function toPreview(plans: readonly ListingPlan[], loaded: ReadonlyMap<string, Loaded>, summary: PropagationSummary): PropagationPreview {
  const items: PreviewItem[] = [];
  for (const plan of plans) {
    if (!plan.hasChanges && !plan.hasLockedSkip && plan.blockedReasons.length === 0) continue;
    items.push({
      listingId: plan.listingId,
      label: plan.label,
      syncStatus: loaded.get(plan.listingId)?.syncStatus ?? "local",
      changes: groupLines(plan, "apply"),
      locked: groupLines(plan, "locked"),
      blocked: plan.blockedReasons,
    });
  }
  return { summary, items };
}

/**
 * Profile bagli ilanlarin profilin (kaydedilmis ya da `profileOverride` ile onerilen) halinden farkini hesaplar;
 * hicbir sey yazmaz. Profil yoksa null.
 */
export async function previewProfilePropagation(
  profileId: string,
  profileOverride?: ProfileDTO,
): Promise<PropagationPreview | null> {
  const [profile, media] = await Promise.all([profileOverride ?? getProfile(profileId), loadPropagationMedia(profileId)]);
  if (!profile || !media) return null;
  const loaded = await loadLinked(prisma, { profileId });
  const { plans, summary } = planProfile(profile, media, loaded.map((l) => l.listing));
  return toPreview(plans, new Map(loaded.map((l) => [l.listing.id, l])), summary);
}

// --- Bagli ilan listesi ----------------------------------------------------------------------------

export type LinkedListingItem = {
  id: string;
  label: string;
  state: string;
  syncStatus: SyncStatus;
  lockedGroups: LockGroup[];
  /** Kilitsiz bir grup profilden farkli (uygulanabilir) */
  differs: boolean;
};

export async function listLinkedListings(profileId: string): Promise<LinkedListingItem[]> {
  const [profile, media] = await Promise.all([getProfile(profileId), loadPropagationMedia(profileId)]);
  const loaded = await loadLinked(prisma, { profileId });
  const plans = profile && media ? planProfile(profile, media, loaded.map((l) => l.listing)).plans : [];
  const byId = new Map(plans.map((p) => [p.listingId, p]));
  return loaded.map((l) => ({
    id: l.listing.id,
    label: l.listing.label,
    state: l.state,
    syncStatus: l.syncStatus,
    lockedGroups: [...l.listing.lockedGroups],
    differs: byId.get(l.listing.id)?.hasChanges ?? false,
  }));
}

// --- Uygulama ----------------------------------------------------------------------------------------

export type ApplyResult = {
  /** Yazilan ilan sayisi */
  updated: number;
  priceListings: number;
  variationListings: number;
  mediaListings: number;
  /** Kilit nedeniyle atlanan ilan sayisi */
  lockedSkipped: number;
  /** Uygulanamayan ilan sayisi */
  blocked: number;
  /** Etsy'ye gonderilmis olup "Değişti" durumuna gecen ilan sayisi */
  markedDirty: number;
};

const emptyResult = (): ApplyResult => ({
  updated: 0,
  priceListings: 0,
  variationListings: 0,
  mediaListings: 0,
  lockedSkipped: 0,
  blocked: 0,
  markedDirty: 0,
});

/** Plani tek ilana yazar (yalnizca fiyat + medya gruplari; baska hicbir alan degismez). Yazildiysa true. */
async function writePlan(tx: Db, loaded: Loaded, plan: ListingPlan, only?: readonly LockGroup[]): Promise<{ wrote: boolean; dirty: boolean }> {
  const doPricing = plan.pricing.apply && (!only || only.includes("pricing"));
  const doMedia = plan.media.apply && (!only || only.includes("media"));
  if (!doPricing && !doMedia) return { wrote: false, dirty: false };
  const id = loaded.listing.id;
  const data: Prisma.ListingUncheckedUpdateInput = {};

  if (doPricing) {
    const d = plan.pricing.diff.desired;
    data.price = d.priceCents;
    data.priceMatrix = JSON.stringify(normalizePriceMatrix(d.priceMatrix));
    data.priceVaryOn = d.priceVaryOn;
    // Kalan degerlerin stok/SKU/aktiflik ayari korunur; yeni degerler varsayilanla gelir.
    const prev = new Map(loaded.listing.variations.map((v) => [`${v.propertyName}\u0001${v.value}`, v]));
    await tx.listingVariation.deleteMany({ where: { listingId: id } });
    if (d.variations.length > 0) {
      await tx.listingVariation.createMany({
        data: d.variations.map((v, position) => {
          const old = prev.get(`${v.propertyName}\u0001${v.value}`);
          return {
            listingId: id,
            propertyName: v.propertyName,
            value: v.value,
            price: v.priceCents,
            quantity: old?.quantity ?? null,
            sku: old?.sku ?? null,
            isEnabled: old?.isEnabled ?? true,
            position,
          };
        }),
      });
    }
  }

  if (doMedia) {
    const m = plan.media.diff;
    if (m.photosChanged) {
      if (m.removeIds.length > 0) await tx.listingImage.deleteMany({ where: { id: { in: m.removeIds }, listingId: id } });
      const currentRank = new Map(loaded.listing.images.map((i) => [i.id, i.rank]));
      const created: Prisma.ListingImageCreateManyInput[] = [];
      for (const img of m.desiredImages) {
        if (img.kind === "new") {
          const newId = randomUUID();
          created.push({
            id: newId,
            listingId: id,
            url: listingImageThumbUrl(newId),
            rank: img.rank,
            driveFileId: img.driveFileId,
            source: "fixed",
          });
        } else if (currentRank.get(img.id) !== img.rank) {
          await tx.listingImage.update({ where: { id: img.id }, data: { rank: img.rank } });
        }
      }
      if (created.length > 0) await tx.listingImage.createMany({ data: created });
    }
    if (m.videoChanged) data.videoDriveFileId = m.desiredVideo;
  }

  const dirty = loaded.syncStatus === "synced";
  if (dirty) data.syncStatus = "dirty";
  await tx.listing.update({ where: { id }, data });
  return { wrote: true, dirty };
}

/**
 * Profile bagli ilanlara profilin guncel fiyat/varyasyon ve medya degerlerini yazar (kilitli gruplar atlanir).
 * Planlar her toplu islemin (transaction) icinde ilanlar yeniden okunarak hesaplanir. Etsy'ye hicbir sey gonderilmez.
 */
export async function applyProfilePropagation(
  profileId: string,
  opts: { listingIds?: readonly string[]; only?: readonly LockGroup[] } = {},
): Promise<ApplyResult | null> {
  const [profile, media] = await Promise.all([getProfile(profileId), loadPropagationMedia(profileId)]);
  if (!profile || !media) return null;

  const ids = opts.listingIds
    ? [...opts.listingIds]
    : (await prisma.listing.findMany({ where: { profileId }, select: { id: true }, orderBy: { createdAt: "asc" } })).map((r) => r.id);

  const result = emptyResult();
  for (let i = 0; i < ids.length; i += APPLY_BATCH_SIZE) {
    const chunk = ids.slice(i, i + APPLY_BATCH_SIZE);
    await prisma.$transaction(async (tx) => {
      const loaded = await loadLinked(tx, { id: { in: chunk }, profileId });
      const { plans } = planProfile(profile, media, loaded.map((l) => l.listing));
      for (const plan of plans) {
        const l = loaded.find((x) => x.listing.id === plan.listingId)!;
        if (plan.hasLockedSkip) result.lockedSkipped++;
        if (plan.blockedReasons.length > 0) result.blocked++;
        const only = opts.only;
        const w = await writePlan(tx, l, plan, only);
        if (!w.wrote) continue;
        result.updated++;
        if (w.dirty) result.markedDirty++;
        const pricing = plan.pricing.apply && (!only || only.includes("pricing"));
        if (pricing && plan.pricing.diff.priceChanged) result.priceListings++;
        if (pricing && plan.pricing.diff.variationsChanged) result.variationListings++;
        if (plan.media.apply && (!only || only.includes("media"))) result.mediaListings++;
      }
    }, TX_OPTIONS);
  }
  return result;
}

// --- Profile geri baglama ----------------------------------------------------------------------------------

/**
 * Secili ilanlarda verilen gruplarin (varsayilan: ikisi) kilidini kaldirir; `applyNow` ise profilin guncel
 * degerlerini hemen uygular (yalnizca kilidi kaldirilan gruplar). Kilidi kaldirilan ilan sayisini ve uygulama
 * sonucunu dondurur.
 */
export async function relinkListings(
  listingIds: readonly string[],
  groups: readonly LockGroup[] = LOCK_GROUPS,
  applyNow = false,
): Promise<{ unlocked: number; applied: ApplyResult | null }> {
  const targets = groups.length > 0 ? groups : LOCK_GROUPS;
  const rows = await prisma.listing.findMany({
    where: { id: { in: [...listingIds] } },
    select: { id: true, profileId: true, lockedGroups: true },
  });
  let unlocked = 0;
  for (let i = 0; i < rows.length; i += APPLY_BATCH_SIZE) {
    const chunk = rows.slice(i, i + APPLY_BATCH_SIZE);
    await prisma.$transaction(async (tx) => {
      for (const r of chunk) {
        const cur = parseLockedGroups(r.lockedGroups);
        const next = cur.filter((g) => !targets.includes(g));
        if (next.length === cur.length) continue;
        await tx.listing.update({ where: { id: r.id }, data: { lockedGroups: serializeLockedGroups(next) } });
        unlocked++;
      }
    }, TX_OPTIONS);
  }

  let applied: ApplyResult | null = null;
  if (applyNow) {
    const byProfile = new Map<string, string[]>();
    for (const r of rows) {
      if (!r.profileId) continue;
      byProfile.set(r.profileId, [...(byProfile.get(r.profileId) ?? []), r.id]);
    }
    for (const [profileId, ids] of byProfile) {
      const res = await applyProfilePropagation(profileId, { listingIds: ids, only: targets });
      if (!res) continue;
      applied = applied ? mergeResults(applied, res) : res;
    }
  }
  return { unlocked, applied };
}

function mergeResults(a: ApplyResult, b: ApplyResult): ApplyResult {
  return {
    updated: a.updated + b.updated,
    priceListings: a.priceListings + b.priceListings,
    variationListings: a.variationListings + b.variationListings,
    mediaListings: a.mediaListings + b.mediaListings,
    lockedSkipped: a.lockedSkipped + b.lockedSkipped,
    blocked: a.blocked + b.blocked,
    markedDirty: a.markedDirty + b.markedDirty,
  };
}
