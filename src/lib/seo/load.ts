// SEO puanini ilanlar icin TOPLU hesaplar (baglam sorgulari ilan basina degil, toplu). Yalnizca okur.
import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { parseProfileModels } from "@/lib/brand-catalog/multi-profile";
import { prisma } from "@/lib/db";
import type { ListingDTO } from "@/lib/listing-types";
import { listListingsFull } from "@/lib/repositories/listings";
import { resolveListingTexts } from "@/lib/templates/listing-template";
import { supportedTargets } from "@/lib/translations/languages";
import { scoreSeo, SEO_LOW_SCORE, type SeoResult } from "./score";

const CHUNK = 400;
const SEO_TAKE = 2000;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
const uniq = <T>(xs: readonly (T | null | undefined)[]): T[] => [...new Set(xs.filter((x): x is T => x != null))];

export async function computeSeo(listings: readonly ListingDTO[]): Promise<Map<string, SeoResult>> {
  const out = new Map<string, SeoResult>();
  if (listings.length === 0) return out;
  const apps = listings.filter((l) => l.origin !== "imported");

  const skus = new Map<string, { code: string; designs: number }>();
  for (const ids of chunks(uniq(apps.map((l) => l.skuId)))) {
    const rows = await prisma.sku.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, _count: { select: { designs: true } } } });
    for (const r of rows) skus.set(r.id, { code: r.code, designs: r._count.designs });
  }
  const sections = new Map<string, string>();
  for (const ids of chunks(uniq(apps.map((l) => l.sectionId)))) {
    const rows = await prisma.section.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    for (const r of rows) sections.set(r.id, r.name);
  }
  // Ceviri kapsami: ilanin kendi ceviri satiri ya da profilin dil sablonu (gonderimde olusur)
  const targets = supportedTargets() as string[];
  const ownLangs = new Map<string, Set<string>>();
  for (const ids of chunks(apps.map((l) => l.id))) {
    const rows = await prisma.listingTranslation.findMany({ where: { listingId: { in: ids } }, select: { listingId: true, language: true } });
    for (const r of rows) ownLangs.set(r.listingId, (ownLangs.get(r.listingId) ?? new Set()).add(r.language));
  }
  await loadCatalogRegistry();
  const catalogStyles = new Map<string, string | null>();
  const catalogModels = new Map<string, { id: string; label: string }[]>();
  for (const ids of chunks(uniq(apps.map((l) => l.profileId)))) {
    const rows = await prisma.listingProfile.findMany({ where: { id: { in: ids } }, select: { id: true, catalogStyle: true, catalogModels: true } });
    for (const r of rows) {
      catalogStyles.set(r.id, r.catalogStyle);
      catalogModels.set(r.id, parseProfileModels(r.catalogModels));
    }
  }
  const profileLangs = new Map<string, Set<string>>();
  for (const ids of chunks(uniq(apps.map((l) => l.profileId)))) {
    const rows = await prisma.profileTranslation.findMany({ where: { profileId: { in: ids } }, select: { profileId: true, language: true, description: true } });
    for (const r of rows) if (r.description.trim()) profileLangs.set(r.profileId, (profileLangs.get(r.profileId) ?? new Set()).add(r.language));
  }

  for (const l of listings) {
    const imported = l.origin === "imported";
    let title = l.title;
    let description = l.description;
    if (!imported) {
      const sku = l.skuId ? skus.get(l.skuId) : undefined;
      const r = resolveListingTexts(l, { skuCode: sku?.code ?? l.sku, sectionName: l.sectionId ? (sections.get(l.sectionId) ?? null) : null, designCount: sku?.designs ?? null, catalogStyle: l.profileId ? (catalogStyles.get(l.profileId) ?? null) : null, catalogModels: l.profileId ? (catalogModels.get(l.profileId) ?? null) : null });
      title = r.title;
      description = r.description;
    }
    const have = new Set([...(ownLangs.get(l.id) ?? []), ...(l.profileId ? (profileLangs.get(l.profileId) ?? []) : [])]);
    out.set(
      l.id,
      scoreSeo({
        title,
        description,
        tags: l.tags,
        imageCount: l.images.length,
        hasVideo: imported ? null : Boolean(l.videoDriveFileId),
        attributeCount: imported ? null : l.attributes.filter((a) => a.valueIds.length > 0).length,
        materialCount: l.materials.length,
        priceCents: l.price,
        sku: l.sku,
        translations: imported ? null : { present: targets.filter((t) => have.has(t)).length, expected: targets.length },
      }),
    );
  }
  return out;
}

/** Kimliklerden tam ilanlari okuyup SEO sonuclarini uretir (parca parca). */
export async function computeSeoByIds(ids: readonly string[]): Promise<Map<string, SeoResult>> {
  const out = new Map<string, SeoResult>();
  for (const part of chunks(ids)) {
    const listings = await listListingsFull({ ids: part, take: CHUNK });
    for (const [id, r] of await computeSeo(listings)) out.set(id, r);
  }
  return out;
}

/** Gelen kutusu: puani esigin altindaki uygulama ilanlari sayisi. */
export async function countLowSeoListings(): Promise<number> {
  const apps = await listListingsFull({ origin: "app", take: SEO_TAKE });
  const scores = await computeSeo(apps);
  let n = 0;
  for (const r of scores.values()) if (r.score < SEO_LOW_SCORE) n++;
  return n;
}
