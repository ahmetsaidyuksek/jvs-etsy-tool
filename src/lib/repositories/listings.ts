import "server-only";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import type { Listing, Prisma } from "@/generated/prisma/client";
import {
  DEFAULT_CURRENCY,
  DEFAULT_LISTING_STATE,
  DEFAULT_SYNC_STATUS,
  DEFAULT_WHEN_MADE,
  DEFAULT_WHO_MADE,
  listingImageInputSchema,
  listingInputSchema,
  listingVariationInputSchema,
  parseJsonArray,
  toCents,
  type ListingDTO,
  type ListingImageDTO,
  type ListingInput,
  type ListingListItemDTO,
  type ListingState,
  type ListingVariationDTO,
  type SyncStatus,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";

type ParsedListingInput = z.output<typeof listingInputSchema>;
type ParsedImage = z.output<typeof listingImageInputSchema>;
type ParsedVariation = z.output<typeof listingVariationInputSchema>;

const listingInclude = {
  images: { orderBy: { rank: "asc" } },
  variations: { orderBy: [{ position: "asc" }, { id: "asc" }] },
} satisfies Prisma.ListingInclude;

const listItemInclude = {
  images: { orderBy: { rank: "asc" }, take: 1 },
  _count: { select: { images: true, variations: true } },
} satisfies Prisma.ListingInclude;

type ListingWithRelations = Prisma.ListingGetPayload<{ include: typeof listingInclude }>;
type ListingListRow = Prisma.ListingGetPayload<{ include: typeof listItemInclude }>;

// --- Mapping ----------------------------------------------------------------

function toBaseDTO(row: Listing): Omit<ListingDTO, "images" | "variations"> {
  return {
    id: row.id,
    etsyListingId: row.etsyListingId,
    title: row.title,
    description: row.description,
    price: row.price,
    currencyCode: row.currencyCode,
    quantity: row.quantity,
    sku: row.sku,
    tags: parseJsonArray(row.tags),
    materials: parseJsonArray(row.materials),
    taxonomyId: row.taxonomyId,
    whoMade: row.whoMade as WhoMade,
    whenMade: row.whenMade as WhenMade,
    isSupply: row.isSupply,
    isDigital: row.isDigital,
    productionPartnerIds: parseJsonArray(row.productionPartnerIds),
    shippingProfileId: row.shippingProfileId,
    returnPolicyId: row.returnPolicyId,
    readinessStateId: row.readinessStateId,
    profileId: row.profileId,
    nicheId: row.nicheId,
    designId: row.designId,
    state: row.state as ListingState,
    syncStatus: row.syncStatus as SyncStatus,
    syncError: row.syncError,
    lastSyncedAt: row.lastSyncedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toListingDTO(row: ListingWithRelations): ListingDTO {
  const images: ListingImageDTO[] = row.images.map((img) => ({
    id: img.id,
    url: img.url,
    etsyImageId: img.etsyImageId,
    rank: img.rank,
    altText: img.altText,
  }));
  const variations: ListingVariationDTO[] = row.variations.map((v) => ({
    id: v.id,
    propertyName: v.propertyName,
    value: v.value,
    price: v.price,
    quantity: v.quantity,
    sku: v.sku,
    isEnabled: v.isEnabled,
  }));
  return { ...toBaseDTO(row), images, variations };
}

function toListItemDTO(row: ListingListRow): ListingListItemDTO {
  return {
    ...toBaseDTO(row),
    imageCount: row._count.images,
    variationCount: row._count.variations,
    firstImageUrl: row.images[0]?.url ?? null,
  };
}

// --- Input -> Prisma data ---------------------------------------------------

function buildImageRows(images: ParsedImage[]): Prisma.ListingImageCreateWithoutListingInput[] {
  return images.map((img, index) => ({
    url: img.url,
    altText: img.altText ?? null,
    rank: img.rank ?? index + 1,
  }));
}

function buildVariationRows(
  variations: ParsedVariation[],
): Prisma.ListingVariationCreateWithoutListingInput[] {
  return variations.map((v, index) => ({
    propertyName: v.propertyName,
    value: v.value,
    price: v.price == null ? null : toCents(v.price),
    quantity: v.quantity ?? null,
    sku: v.sku ?? null,
    isEnabled: v.isEnabled ?? true,
    position: index,
  }));
}

/** Yalnizca girdide bulunan alanlari update verisine cevirir. */
function buildScalarUpdate(input: Partial<ParsedListingInput>): Prisma.ListingUncheckedUpdateInput {
  const data: Prisma.ListingUncheckedUpdateInput = {};
  if (input.etsyListingId !== undefined) data.etsyListingId = input.etsyListingId;
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  if (input.price !== undefined) data.price = toCents(input.price);
  if (input.currencyCode !== undefined) data.currencyCode = input.currencyCode;
  if (input.quantity !== undefined) data.quantity = input.quantity;
  if (input.sku !== undefined) data.sku = input.sku;
  if (input.tags !== undefined) data.tags = JSON.stringify(input.tags);
  if (input.materials !== undefined) data.materials = JSON.stringify(input.materials);
  if (input.taxonomyId !== undefined) data.taxonomyId = input.taxonomyId;
  if (input.whoMade !== undefined) data.whoMade = input.whoMade;
  if (input.whenMade !== undefined) data.whenMade = input.whenMade;
  if (input.isSupply !== undefined) data.isSupply = input.isSupply;
  if (input.isDigital !== undefined) data.isDigital = input.isDigital;
  if (input.productionPartnerIds !== undefined)
    data.productionPartnerIds = JSON.stringify(input.productionPartnerIds);
  if (input.shippingProfileId !== undefined) data.shippingProfileId = input.shippingProfileId;
  if (input.returnPolicyId !== undefined) data.returnPolicyId = input.returnPolicyId;
  if (input.readinessStateId !== undefined) data.readinessStateId = input.readinessStateId;
  if (input.profileId !== undefined) data.profileId = input.profileId;
  if (input.nicheId !== undefined) data.nicheId = input.nicheId;
  if (input.designId !== undefined) data.designId = input.designId;
  if (input.state !== undefined) data.state = input.state;
  return data;
}

// --- Okuma -------------------------------------------------------------------

export type ListListingsParams = {
  state?: ListingState;
  syncStatus?: SyncStatus;
  /** Baslik, SKU ya da Etsy ilan numarasinda arar */
  search?: string;
  take?: number;
  skip?: number;
};

function buildListWhere(params: ListListingsParams): Prisma.ListingWhereInput {
  const where: Prisma.ListingWhereInput = {};
  if (params.state) where.state = params.state;
  if (params.syncStatus) where.syncStatus = params.syncStatus;
  const q = params.search?.trim();
  if (q) {
    where.OR = [
      { title: { contains: q } },
      { sku: { contains: q } },
      { etsyListingId: { contains: q } },
    ];
  }
  return where;
}

/** Liste gorunumu icin ilanlar (en son guncellenen once). */
export async function listListings(params: ListListingsParams = {}): Promise<ListingListItemDTO[]> {
  const take = Math.min(Math.max(params.take ?? 50, 1), 200);
  const rows = await prisma.listing.findMany({
    where: buildListWhere(params),
    orderBy: { updatedAt: "desc" },
    take,
    skip: params.skip ?? 0,
    include: listItemInclude,
  });
  return rows.map(toListItemDTO);
}

/** Ayni filtrelerle toplam ilan sayisi (sayfalama icin). */
export async function countListings(params: Omit<ListListingsParams, "take" | "skip"> = {}): Promise<number> {
  return prisma.listing.count({ where: buildListWhere(params) });
}

export async function getListing(id: string): Promise<ListingDTO | null> {
  const row = await prisma.listing.findUnique({ where: { id }, include: listingInclude });
  return row ? toListingDTO(row) : null;
}

// --- Yazma -------------------------------------------------------------------

export async function createListing(input: ListingInput): Promise<ListingDTO> {
  const parsed = listingInputSchema.parse(input);
  const row = await prisma.listing.create({
    data: {
      etsyListingId: parsed.etsyListingId ?? null,
      title: parsed.title,
      description: parsed.description,
      price: toCents(parsed.price),
      currencyCode: parsed.currencyCode ?? DEFAULT_CURRENCY,
      quantity: parsed.quantity ?? 1,
      sku: parsed.sku ?? null,
      tags: JSON.stringify(parsed.tags ?? []),
      materials: JSON.stringify(parsed.materials ?? []),
      taxonomyId: parsed.taxonomyId ?? null,
      whoMade: parsed.whoMade ?? DEFAULT_WHO_MADE,
      whenMade: parsed.whenMade ?? DEFAULT_WHEN_MADE,
      isSupply: parsed.isSupply ?? false,
      isDigital: parsed.isDigital ?? false,
      productionPartnerIds: JSON.stringify(parsed.productionPartnerIds ?? []),
      shippingProfileId: parsed.shippingProfileId ?? null,
      returnPolicyId: parsed.returnPolicyId ?? null,
      readinessStateId: parsed.readinessStateId ?? null,
      profileId: parsed.profileId ?? null,
      nicheId: parsed.nicheId ?? null,
      designId: parsed.designId ?? null,
      state: parsed.state ?? DEFAULT_LISTING_STATE,
      syncStatus: DEFAULT_SYNC_STATUS,
      images: { create: buildImageRows(parsed.images ?? []) },
      variations: { create: buildVariationRows(parsed.variations ?? []) },
    },
    include: listingInclude,
  });
  return toListingDTO(row);
}

/**
 * Kismi guncelleme. images/variations gonderilirse mevcut kayitlar silinip yenileri yazilir.
 * Ilan daha once "synced" durumdaysa syncStatus "dirty" olur. Ilan yoksa null doner.
 */
export async function updateListing(id: string, input: Partial<ListingInput>): Promise<ListingDTO | null> {
  const parsed = listingInputSchema.partial().parse(input);

  const found = await prisma.$transaction(async (tx) => {
    const current = await tx.listing.findUnique({ where: { id }, select: { syncStatus: true } });
    if (!current) return false;

    const data = buildScalarUpdate(parsed);
    if (current.syncStatus === "synced") data.syncStatus = "dirty";

    if (parsed.images !== undefined) {
      // Ayni URL'li gorsellerin Etsy kimligini koru; yoksa sonraki gonderimde Etsy'ye tekrar yuklenir.
      const existing = await tx.listingImage.findMany({
        where: { listingId: id, etsyImageId: { not: null } },
        select: { url: true, etsyImageId: true },
      });
      const etsyIdByUrl = new Map(existing.map((e) => [e.url, e.etsyImageId]));
      await tx.listingImage.deleteMany({ where: { listingId: id } });
      data.images = {
        create: buildImageRows(parsed.images).map((row) => ({
          ...row,
          etsyImageId: etsyIdByUrl.get(row.url) ?? null,
        })),
      };
    }
    if (parsed.variations !== undefined) {
      await tx.listingVariation.deleteMany({ where: { listingId: id } });
      data.variations = { create: buildVariationRows(parsed.variations) };
    }

    await tx.listing.update({ where: { id }, data });
    return true;
  });

  return found ? getListing(id) : null;
}

/** Ilani ve iliskili gorsel/varyasyonlarini siler. Silinen kayit sayisini doner. */
export async function deleteListings(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  return prisma.$transaction(async (tx) => {
    // Iliskili kayitlar once silinir; FK davranisina bagli kalmamak icin acikca yapilir.
    await tx.listingImage.deleteMany({ where: { listingId: { in: ids } } });
    await tx.listingVariation.deleteMany({ where: { listingId: { in: ids } } });
    const result = await tx.listing.deleteMany({ where: { id: { in: ids } } });
    return result.count;
  });
}

export async function deleteListing(id: string): Promise<boolean> {
  return (await deleteListings([id])) > 0;
}

/** Ilani kopyalar. Kopya taslak olur, Etsy ilan numarasi ve senkron bilgisi temizlenir. */
export async function duplicateListing(id: string): Promise<ListingDTO | null> {
  const src = await prisma.listing.findUnique({ where: { id }, include: listingInclude });
  if (!src) return null;

  const copy = await prisma.listing.create({
    data: {
      etsyListingId: null,
      title: `${src.title} (Kopya)`.slice(0, 140),
      description: src.description,
      price: src.price,
      currencyCode: src.currencyCode,
      quantity: src.quantity,
      sku: src.sku,
      tags: src.tags,
      materials: src.materials,
      taxonomyId: src.taxonomyId,
      whoMade: src.whoMade,
      whenMade: src.whenMade,
      isSupply: src.isSupply,
      isDigital: src.isDigital,
      productionPartnerIds: src.productionPartnerIds,
      shippingProfileId: src.shippingProfileId,
      returnPolicyId: src.returnPolicyId,
      readinessStateId: src.readinessStateId,
      // profileId/designId kopyalanmaz: (designId, profileId) cifti benzersizdir
      nicheId: src.nicheId,
      state: DEFAULT_LISTING_STATE,
      syncStatus: DEFAULT_SYNC_STATUS,
      syncError: null,
      lastSyncedAt: null,
      images: {
        create: src.images.map((img) => ({
          url: img.url,
          etsyImageId: null,
          rank: img.rank,
          altText: img.altText,
        })),
      },
      variations: {
        create: src.variations.map((v) => ({
          propertyName: v.propertyName,
          value: v.value,
          price: v.price,
          quantity: v.quantity,
          sku: v.sku,
          isEnabled: v.isEnabled,
          position: v.position,
        })),
      },
    },
    include: listingInclude,
  });
  return toListingDTO(copy);
}

// --- Toplu duzenleme ---------------------------------------------------------

export type ListListingsFullParams = {
  /** Birden fazla durumu birlikte filtreler (or. local|dirty|error) */
  syncStatuses?: SyncStatus[];
  ids?: string[];
  take?: number;
};

/** Gorsel ve varyasyonlariyla birlikte tam ilanlar (toplu duzenleme / disa aktarma). */
export async function listListingsFull(params: ListListingsFullParams = {}): Promise<ListingDTO[]> {
  const where: Prisma.ListingWhereInput = {};
  if (params.syncStatuses?.length) where.syncStatus = { in: params.syncStatuses };
  if (params.ids) where.id = { in: params.ids };
  const rows = await prisma.listing.findMany({
    where,
    orderBy: { createdAt: "asc" },
    take: Math.min(Math.max(params.take ?? 1000, 1), 5000),
    include: listingInclude,
  });
  return rows.map(toListingDTO);
}

/** SKU -> bu SKU'ya sahip ilan kimlikleri (en eski once). SKU benzersiz olmadigi icin liste doner. */
export async function findListingIdsBySkus(skus: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  const unique = [...new Set(skus.filter(Boolean))];
  if (unique.length === 0) return result;
  const rows = await prisma.listing.findMany({
    where: { sku: { in: unique } },
    select: { id: true, sku: true },
    orderBy: { createdAt: "asc" },
  });
  for (const r of rows) {
    if (!r.sku) continue;
    const arr = result.get(r.sku) ?? [];
    arr.push(r.id);
    result.set(r.sku, arr);
  }
  return result;
}
