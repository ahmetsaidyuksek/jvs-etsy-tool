import "server-only";
import { prisma } from "@/lib/db";
import { legacyAxes, rowToLegacyView, rowToModel } from "@/lib/variations/legacy";
import { parsePriceVaryOn } from "@/lib/listing-types";
import type { CostProfile } from "./cost";
import { buildListingIndex, type ListingIndex, type ListingRef } from "./match";
import type { NameHints } from "./parse";

export type SalesRefs = {
  listings: ListingRef[];
  index: ListingIndex;
  costProfiles: Map<string, CostProfile>;
  /** profileId -> beden/renk varyasyon adlari */
  nameHints: Map<string, NameHints>;
};

/** Eslestirme icin yerel ilanlar, bolumler ve profil maliyet verisi. */
export async function loadSalesRefs(): Promise<SalesRefs> {
  const [rows, sections, profiles] = await Promise.all([
    prisma.listing.findMany({
      where: { state: { notIn: ["draft"] } },
      select: {
        id: true,
        etsyListingId: true,
        sku: true,
        title: true,
        state: true,
        profileId: true,
        etsyCreatedAt: true,
        createdAt: true,
        section: { select: { name: true } },
        skuRef: { select: { code: true } },
        profile: { select: { name: true } },
      },
    }),
    prisma.section.findMany({ select: { code: true, name: true } }),
    prisma.listingProfile.findMany(),
  ]);
  const listings: ListingRef[] = rows.map((l) => ({
    id: l.id,
    etsyListingId: l.etsyListingId,
    sku: l.sku,
    skuCode: l.skuRef?.code ?? null,
    title: l.title,
    state: l.state,
    sectionName: l.section?.name ?? null,
    profileId: l.profileId,
    profileName: l.profile?.name ?? null,
    startedAt: l.etsyCreatedAt ?? l.createdAt,
  }));
  const costProfiles = new Map<string, CostProfile>();
  const nameHints = new Map<string, NameHints>();
  for (const p of profiles) {
    const legacy = rowToLegacyView(p);
    costProfiles.set(p.id, {
      price: p.price,
      baseCostCents: p.baseCostCents,
      sizes: legacy.sizes,
      colors: legacy.colors,
      cellOverrides: legacy.cellOverrides,
      priceVaryOn: parsePriceVaryOn(legacy.priceVaryOn),
      sizeGroupPrices: legacy.sizeGroupPrices,
      sizeName: legacy.sizeName,
      colorName: legacy.colorName,
    });
    const model = rowToModel(p);
    const axes = legacyAxes(model);
    nameHints.set(p.id, {
      sizeName: legacy.sizeName,
      colorName: legacy.colorName,
      otherNames: model.variations.filter((_, i) => i !== axes.size && i !== axes.color).map((v) => v.name),
    });
  }
  return { listings, index: buildListingIndex(listings, sections), costProfiles, nameHints };
}
