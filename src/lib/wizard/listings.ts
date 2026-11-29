// "Yeni urun" sihirbazinin 3. ve 4. adimlari icin sunucu verisi: yeni taslak ilanlar, metin onizlemesi ve yayina hazirlik.
import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { parseProfileModels } from "@/lib/brand-catalog/multi-profile";
import { prisma } from "@/lib/db";
import { computeReadiness } from "@/lib/readiness/load";
import { listListingsFull } from "@/lib/repositories/listings";
import { buildTemplateContext, resolveListingTexts, type TemplateContext } from "@/lib/templates/listing-template";
import type { ListingOrigin, ListingState, SyncStatus } from "@/lib/listing-types";
import { MAX_WIZARD_LISTINGS } from "./state";

export type WizardReadiness = {
  applicable: boolean;
  errors: number;
  warnings: number;
  items: { id: string; level: "error" | "warn"; message: string; fix?: { href: string; label: string } }[];
};

export type WizardListingRow = {
  id: string;
  sku: string;
  title: string;
  tags: string[];
  /** Sablon kodlari cozulmus aciklamanin baslangici */
  descriptionPreview: string;
  descriptionLength: number;
  profileName: string | null;
  imageCount: number;
  state: ListingState;
  syncStatus: SyncStatus;
  origin: ListingOrigin;
  etsyListingId: string | null;
  /** Baslik onizlemesi icin sablon baglami (istemcide cozulur) */
  ctx: TemplateContext;
  readiness: WizardReadiness;
};

const PREVIEW_CHARS = 160;

/**
 * Adimda gosterilecek ilan kimliklerini belirler: acik `listings` once; yoksa `skus` ile eslesen, uygulamanin olusturdugu ilanlar.
 * Magazadan iceri aktarilan (salt okunur) ilanlar hicbir zaman dahil edilmez.
 */
export async function resolveWizardListingIds(listings: readonly string[], skus: readonly string[]): Promise<string[]> {
  if (listings.length > 0) {
    const rows = await prisma.listing.findMany({
      where: { id: { in: [...listings] }, origin: "app" },
      select: { id: true },
    });
    const ok = new Set(rows.map((r) => r.id));
    return listings.filter((id) => ok.has(id));
  }
  if (skus.length > 0) {
    const rows = await prisma.listing.findMany({
      where: { skuId: { in: [...skus] }, origin: "app" },
      orderBy: { createdAt: "asc" },
      select: { id: true },
      take: MAX_WIZARD_LISTINGS,
    });
    return rows.map((r) => r.id);
  }
  return [];
}

export async function loadWizardListings(ids: readonly string[]): Promise<WizardListingRow[]> {
  if (ids.length === 0) return [];
  const all = await listListingsFull({ ids: [...ids], take: MAX_WIZARD_LISTINGS });
  const byId = new Map(all.map((l) => [l.id, l]));
  const listings = ids.flatMap((id) => {
    const l = byId.get(id);
    return l && l.origin === "app" ? [l] : [];
  });
  if (listings.length === 0) return [];

  const skuIds = [...new Set(listings.map((l) => l.skuId).filter((x): x is string => x != null))];
  const sectionIds = [...new Set(listings.map((l) => l.sectionId).filter((x): x is string => x != null))];
  const profileIds = [...new Set(listings.map((l) => l.profileId).filter((x): x is string => x != null))];
  const [skus, sections, profiles, readiness] = await Promise.all([
    skuIds.length ? prisma.sku.findMany({ where: { id: { in: skuIds } }, select: { id: true, code: true, _count: { select: { designs: true } } } }) : [],
    sectionIds.length ? prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true, name: true } }) : [],
    profileIds.length ? prisma.listingProfile.findMany({ where: { id: { in: profileIds } }, select: { id: true, name: true, catalogStyle: true, catalogModels: true } }) : [],
    computeReadiness(listings),
  ]);
  const skuMap = new Map(skus.map((s) => [s.id, s]));
  const sectionMap = new Map(sections.map((s) => [s.id, s.name]));
  const profileMap = new Map(profiles.map((p) => [p.id, p.name]));
  await loadCatalogRegistry();
  const catalogMap = new Map(profiles.map((p) => [p.id, p.catalogStyle]));
  const modelsMap = new Map(profiles.map((p) => [p.id, parseProfileModels(p.catalogModels)]));

  return listings.map((l) => {
    const sku = l.skuId ? skuMap.get(l.skuId) : undefined;
    const extra = {
      skuCode: sku?.code ?? l.sku,
      sectionName: l.sectionId ? (sectionMap.get(l.sectionId) ?? null) : null,
      designCount: sku?._count.designs ?? null,
      catalogStyle: l.profileId ? (catalogMap.get(l.profileId) ?? null) : null,
      catalogModels: l.profileId ? (modelsMap.get(l.profileId) ?? null) : null,
    };
    const texts = resolveListingTexts(l, extra);
    const r = readiness.get(l.id);
    return {
      id: l.id,
      sku: l.sku ?? "",
      title: l.title,
      tags: l.tags,
      descriptionPreview: texts.description.replace(/\s+/g, " ").trim().slice(0, PREVIEW_CHARS),
      descriptionLength: texts.description.trim().length,
      profileName: l.profileId ? (profileMap.get(l.profileId) ?? null) : null,
      imageCount: l.images.length,
      state: l.state,
      syncStatus: l.syncStatus,
      origin: l.origin,
      etsyListingId: l.etsyListingId,
      ctx: buildTemplateContext(l, extra),
      readiness: r
        ? { applicable: r.applicable, errors: r.errors, warnings: r.warnings, items: r.items.map((i) => ({ id: i.id, level: i.level, message: i.message, fix: i.fix })) }
        : { applicable: false, errors: 0, warnings: 0, items: [] },
    };
  });
}
