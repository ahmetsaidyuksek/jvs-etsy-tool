// "Yayina hazirlik" kontrolu icin gereken baglami TEK SEFERDE (toplu) yukler ve listeler icin sonuc haritasi uretir.
import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { parseProfileModels } from "@/lib/brand-catalog/multi-profile";
import { prisma } from "@/lib/db";
import type { ListingDTO } from "@/lib/listing-types";
import { listListingsFull } from "@/lib/repositories/listings";
import { getListingDefaults, type ListingDefaults } from "@/lib/settings";
import { checkListingReadiness, type ReadinessResult } from "./check";
import type { TFunction } from "@/lib/i18n/default-t";

const CHUNK = 400;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const uniq = <T>(xs: readonly (T | null | undefined)[]): T[] => [...new Set(xs.filter((x): x is T => x != null))];

/**
 * Verilen ilanlar icin hazirlik sonuclari (ilan kimligi -> sonuc). Ayarlar, SKU/bolum/profil ve mockup bilgisi
 * ilan basina degil, toplu sorgularla bir kez okunur.
 */
export async function computeReadiness(listings: readonly ListingDTO[], t?: TFunction): Promise<Map<string, ReadinessResult>> {
  const out = new Map<string, ReadinessResult>();
  const apps = listings.filter((l) => l.origin !== "imported");
  for (const l of listings) if (l.origin === "imported") out.set(l.id, checkListingReadiness(l, { defaults: emptyDefaults, t }));
  if (apps.length === 0) return out;

  const defaults = await getListingDefaults();
  const skuIds = uniq(apps.map((l) => l.skuId));
  const sectionIds = uniq(apps.map((l) => l.sectionId));
  const profileIds = uniq(apps.map((l) => l.profileId));
  const mockupDriveIds = uniq(apps.flatMap((l) => l.images.filter((i) => i.source === "mockup").map((i) => i.driveFileId)));

  const skus = new Map<string, { code: string; designs: number }>();
  for (const ids of chunks(skuIds)) {
    const rows = await prisma.sku.findMany({ where: { id: { in: ids } }, select: { id: true, code: true, _count: { select: { designs: true } } } });
    for (const r of rows) skus.set(r.id, { code: r.code, designs: r._count.designs });
  }
  const sections = new Map<string, string>();
  for (const ids of chunks(sectionIds)) {
    const rows = await prisma.section.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    for (const r of rows) sections.set(r.id, r.name);
  }
  const colorNames = new Map<string, string>();
  await loadCatalogRegistry();
  const catalogStyles = new Map<string, string | null>();
  const catalogModels = new Map<string, { id: string; label: string }[]>();
  for (const ids of chunks(profileIds)) {
    const rows = await prisma.listingProfile.findMany({ where: { id: { in: ids } }, select: { id: true, colorName: true, catalogStyle: true, catalogModels: true } });
    for (const r of rows) {
      colorNames.set(r.id, r.colorName);
      catalogStyles.set(r.id, r.catalogStyle);
      catalogModels.set(r.id, parseProfileModels(r.catalogModels));
    }
  }

  // Mockup'tan uretilmis gorsellerin renkleri: GeneratedMockup (driveFileId) -> kutuphane mockup (renk adi; profil baglantisi varsa onun degeri)
  const blankByDrive = new Map<string, string>();
  for (const ids of chunks(mockupDriveIds)) {
    const rows = await prisma.generatedMockup.findMany({ where: { driveFileId: { in: ids } }, select: { driveFileId: true, blankMockupId: true } });
    for (const r of rows) if (r.driveFileId) blankByDrive.set(r.driveFileId, r.blankMockupId);
  }
  const colorByBlank = new Map<string, string>();
  for (const ids of chunks(uniq([...blankByDrive.values()]))) {
    const rows = await prisma.libraryMockup.findMany({ where: { id: { in: ids } }, select: { id: true, color: { select: { name: true } } } });
    for (const r of rows) colorByBlank.set(r.id, r.color.name);
  }
  // Profil baglantisindaki renk degeri (adlar farkliysa) mockup rengi adinin onune gecer
  const linkColor = new Map<string, string>();
  for (const ids of chunks(uniq([...blankByDrive.values()]))) {
    const rows = await prisma.profileMockupLink.findMany({ where: { libraryMockupId: { in: ids }, colorValue: { not: null } }, select: { profileId: true, libraryMockupId: true, colorValue: true } });
    for (const r of rows) if (r.colorValue) linkColor.set(`${r.profileId}:${r.libraryMockupId}`, r.colorValue);
  }

  for (const l of apps) {
    const mockupImages = l.images.filter((i) => i.source === "mockup" && i.driveFileId);
    // Yalnizca mockup uretiminden gelen gorseli olan ilanlarda renk kapsami kontrol edilir
    const mockupColors =
      mockupImages.length > 0
        ? mockupImages.flatMap((i) => {
            const blankId = blankByDrive.get(i.driveFileId as string) ?? "";
            const color = linkColor.get(`${l.profileId ?? ""}:${blankId}`) ?? colorByBlank.get(blankId);
            return color ? [color] : [];
          })
        : undefined;
    const sku = l.skuId ? skus.get(l.skuId) : undefined;
    out.set(
      l.id,
      checkListingReadiness(l, {
        defaults,
        template: { skuCode: sku?.code ?? l.sku, sectionName: l.sectionId ? (sections.get(l.sectionId) ?? null) : null, designCount: sku?.designs ?? null, catalogStyle: l.profileId ? (catalogStyles.get(l.profileId) ?? null) : null, catalogModels: l.profileId ? (catalogModels.get(l.profileId) ?? null) : null },
        mockupColors,
        colorName: l.profileId ? colorNames.get(l.profileId) : undefined,
        t,
      }),
    );
  }
  return out;
}

const emptyDefaults: ListingDefaults = {
  shippingProfileId: null,
  returnPolicyId: null,
  readinessStateId: null,
  productionPartnerIds: [],
  taxonomyId: null,
  whoMade: "i_did",
  whenMade: "made_to_order",
};

/** Kimliklerden tam ilanlari okuyup hazirlik sonuclarini uretir (parca parca). */
export async function computeReadinessByIds(ids: readonly string[], t?: TFunction): Promise<Map<string, ReadinessResult>> {
  const out = new Map<string, ReadinessResult>();
  for (const part of chunks(ids)) {
    const listings = await listListingsFull({ ids: part, take: CHUNK });
    for (const [id, r] of await computeReadiness(listings, t)) out.set(id, r);
  }
  return out;
}
