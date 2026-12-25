import { availableProfiles } from "@/lib/profiles/availability";
import { readSectionSnapshot, selectedShop } from "@/lib/sections/remote";
import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { parseListingQuestions } from "@/lib/personalization";
import { detectManualEdits, parseLockedGroups, serializeLockedGroups } from "@/lib/profiles/propagate";
import type { Listing, Prisma } from "@/generated/prisma/client";
import {
  DEFAULT_CURRENCY,
  DEFAULT_LISTING_STATE,
  DEFAULT_SYNC_STATUS,
  DEFAULT_WHEN_MADE,
  DEFAULT_WHO_MADE,
  listingImageInputSchema,
  listingInputSchema,
  listingImageThumbUrl,
  listingVariationInputSchema,
  parseAttributes,
  parseJsonArray,
  parsePriceMatrix,
  parsePriceVaryOn,
  normalizePriceMatrix,
  assertAtLeastOneEnabled,
  toCents,
  type ListingDTO,
  type ListingImageDTO,
  type ListingInput,
  type ListingListItemDTO,
  type ListingOrigin,
  type ListingState,
  type DimensionUnit,
  type ListingVariationDTO,
  type SyncStatus,
  type WeightUnit,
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
    adsEnabled: row.adsEnabled,
    etsyMissingAt: row.etsyMissingAt,
    origin: row.origin === "imported" ? "imported" : "app",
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
    personalization: parseListingQuestions(row.personalization),
    styles: parseJsonArray(row.styles),
    itemWeight: row.itemWeight,
    itemLength: row.itemLength,
    itemWidth: row.itemWidth,
    itemHeight: row.itemHeight,
    itemWeightUnit: row.itemWeightUnit as WeightUnit | null,
    itemDimensionsUnit: row.itemDimensionsUnit as DimensionUnit | null,
    shouldAutoRenew: row.shouldAutoRenew,
    isTaxable: row.isTaxable,
    attributes: parseAttributes(row.attributes),
    priceMatrix: parsePriceMatrix(row.priceMatrix),
    priceVaryOn: parsePriceVaryOn(row.priceVaryOn),
    profileId: row.profileId,
    etsySectionOverride: row.etsySectionOverride,
    sectionId: row.sectionId,
    skuId: row.skuId,
    state: row.state as ListingState,
    videoDriveFileId: row.videoDriveFileId,
    lockedGroups: parseLockedGroups(row.lockedGroups),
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
    driveFileId: img.driveFileId,
    source: img.source,
    colorValue: img.colorValue,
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
  if (input.personalization !== undefined) data.personalization = JSON.stringify(input.personalization);
  if (input.styles !== undefined) data.styles = JSON.stringify(input.styles);
  if (input.itemWeight !== undefined) data.itemWeight = input.itemWeight;
  if (input.itemLength !== undefined) data.itemLength = input.itemLength;
  if (input.itemWidth !== undefined) data.itemWidth = input.itemWidth;
  if (input.itemHeight !== undefined) data.itemHeight = input.itemHeight;
  if (input.itemWeightUnit !== undefined) data.itemWeightUnit = input.itemWeightUnit;
  if (input.itemDimensionsUnit !== undefined) data.itemDimensionsUnit = input.itemDimensionsUnit;
  if (input.shouldAutoRenew !== undefined) data.shouldAutoRenew = input.shouldAutoRenew;
  if (input.isTaxable !== undefined) data.isTaxable = input.isTaxable;
  if (input.attributes !== undefined) data.attributes = JSON.stringify(input.attributes);
  if (input.priceMatrix !== undefined) data.priceMatrix = JSON.stringify(normalizePriceMatrix(input.priceMatrix));
  if (input.priceVaryOn !== undefined) data.priceVaryOn = input.priceVaryOn;
  if (input.profileId !== undefined) data.profileId = input.profileId;
  if (input.etsySectionOverride !== undefined) data.etsySectionOverride = input.etsySectionOverride;
  if (input.sectionId !== undefined) data.sectionId = input.sectionId;
  if (input.skuId !== undefined) data.skuId = input.skuId;
  if (input.state !== undefined) data.state = input.state;
  return data;
}

// --- Okuma -------------------------------------------------------------------

export type ListListingsParams = {
  /** Kaynak: uygulamada olusturulan ya da magazadan iceri aktarilan */
  origin?: ListingOrigin;
  state?: ListingState;
  syncStatus?: SyncStatus;
  /** Birden fazla senkron durumunu birlikte filtreler (or. local|dirty|error); syncStatus'tan once gelir */
  syncStatuses?: SyncStatus[];
  /** Yalnizca bu bolumdeki ilanlar */
  sectionId?: string;
  /** Yalnizca bu profile bagli ilanlar */
  profileId?: string;
  /** Etsy Ads takibi: on = acik, off = kapali */
  ads?: "on" | "off";
  /** true = yalnizca Etsy'de bulunamayanlar */
  missing?: boolean;
  /** Baslik, SKU ya da Etsy ilan numarasinda arar */
  search?: string;
  /** Yalnizca bu kimlikler (sira updatedAt azalan; sayfalama take/skip ile) */
  ids?: string[];
  take?: number;
  skip?: number;
};

function buildListWhere(params: ListListingsParams): Prisma.ListingWhereInput {
  const where: Prisma.ListingWhereInput = {};
  if (params.origin) where.origin = params.origin;
  if (params.state) where.state = params.state;
  if (params.syncStatuses?.length) where.syncStatus = { in: params.syncStatuses };
  else if (params.syncStatus) where.syncStatus = params.syncStatus;
  if (params.sectionId) where.sectionId = params.sectionId;
  if (params.profileId) where.profileId = params.profileId;
  if (params.ads) where.adsEnabled = params.ads === "on";
  if (params.missing) where.etsyMissingAt = { not: null };
  if (params.ids) where.id = { in: params.ids };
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

/** Filtrelere uyan tum ilan kimlikleri (en son guncellenen once); "Yayina hazirlik" filtresi icin. */
export async function listListingIds(params: Omit<ListListingsParams, "take" | "skip"> = {}): Promise<string[]> {
  const rows = await prisma.listing.findMany({
    where: buildListWhere(params),
    orderBy: { updatedAt: "desc" },
    take: 5000,
    select: { id: true },
  });
  return rows.map((r) => r.id);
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

type ListingLinks = Pick<ListingInput, "etsySectionOverride" | "sectionId" | "skuId" | "profileId">;

// Check foreign keys using the current shop's visible resources. A listing can
// keep a design folder for SKU/template fields and choose a different Etsy ID.
async function validateListingLinks(input: ListingLinks, current?: ListingLinks) {
  const { shop, workspaceId } = await selectedShop();
  const sectionId = input.sectionId === undefined ? current?.sectionId : input.sectionId;
  const skuId = input.skuId === undefined ? current?.skuId : input.skuId;
  const profileId = input.profileId === undefined ? current?.profileId : input.profileId;
  const override = input.etsySectionOverride === undefined ? current?.etsySectionOverride : input.etsySectionOverride;
  const [section, sku, profile] = await Promise.all([
    sectionId ? prisma.section.findUnique({ where: { id: sectionId }, select: { id: true, etsySectionId: true } }) : null,
    skuId ? prisma.sku.findUnique({ where: { id: skuId }, select: { sectionId: true } }) : null,
    profileId ? prisma.listingProfile.findUnique({ where: { id: profileId }, select: { id: true } }) : null,
  ]);
  if ((sectionId && !section) || (skuId && !sku) || (profileId && !profile) || (sectionId && sku && sku.sectionId !== sectionId)) {
    throw new Error("Invalid listing resources for the selected shop.");
  }
  if (profileId && !(await availableProfiles([profileId])).has(profileId)) {
    throw new Error("Profile catalog unavailable for this shop.");
  }
  const etsyId = override ?? section?.etsySectionId;
  if (etsyId) {
    const snapshot = await readSectionSnapshot(workspaceId, shop.id);
    if (!snapshot?.sections.some(row => row.id === etsyId)) throw new Error("Unknown Etsy section for this shop.");
  }
}

export async function listingCreateData(input: ListingInput): Promise<Prisma.ListingUncheckedCreateInput> {
  const parsed = listingInputSchema.parse(input);
  await validateListingLinks(parsed);
  assertAtLeastOneEnabled(
    (parsed.variations ?? []).map((v) => ({ propertyName: v.propertyName, value: v.value, isEnabled: v.isEnabled ?? true })),
    parsed.priceMatrix ?? [],
  );
  return {
      etsyListingId: null,
      origin: "app",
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
      personalization: JSON.stringify(parsed.personalization ?? []),
      styles: JSON.stringify(parsed.styles ?? []),
      itemWeight: parsed.itemWeight ?? null,
      itemLength: parsed.itemLength ?? null,
      itemWidth: parsed.itemWidth ?? null,
      itemHeight: parsed.itemHeight ?? null,
      itemWeightUnit: parsed.itemWeightUnit ?? null,
      itemDimensionsUnit: parsed.itemDimensionsUnit ?? null,
      shouldAutoRenew: parsed.shouldAutoRenew ?? null,
      isTaxable: parsed.isTaxable ?? null,
      attributes: JSON.stringify(parsed.attributes ?? []),
      priceMatrix: JSON.stringify(normalizePriceMatrix(parsed.priceMatrix ?? [])),
      priceVaryOn: parsed.priceVaryOn ?? null,
      profileId: parsed.profileId ?? null,
      etsySectionOverride: parsed.etsySectionOverride ?? null,
      sectionId: parsed.sectionId ?? null,
      skuId: parsed.skuId ?? null,
      state: parsed.state ?? DEFAULT_LISTING_STATE,
      syncStatus: DEFAULT_SYNC_STATUS,
      images: { create: buildImageRows(parsed.images ?? []) },
      variations: { create: buildVariationRows(parsed.variations ?? []) },
  };
}

export async function createListing(input: ListingInput): Promise<ListingDTO> {
  const row = await prisma.listing.create({
    data: await listingCreateData(input),
    include: listingInclude,
  });
  return toListingDTO(row);
}

/**
 * Guncellemenin kaynagi. "manual" = kullanici (toplu duzenleme / ilan formu): fiyat veya gorsel grubunda
 * anlamli bir degisiklik varsa o grup profil degisikliklerinden KILITLENIR. "system" = profil yayilimi,
 * taslak olusturma, mockup motoru: asla kilit olusturmaz.
 */
export type UpdateSource = "manual" | "system";

/** Magazadan iceri aktarilan ilan uygulamada da salt okunurdur; duzenleme/kaydetme reddedilir. */
export class ImportedListingReadOnlyError extends Error {
  constructor(message = "Imported listings are read-only.") {
    super(message);
    this.name = "ImportedListingReadOnlyError";
  }
}

/**
 * Kismi guncelleme. images/variations gonderilirse mevcut kayitlar silinip yenileri yazilir.
 * Ilan daha once "synced" durumdaysa syncStatus "dirty" olur. Ilan yoksa null doner.
 */
export async function updateListing(
  id: string,
  input: Partial<ListingInput>,
  opts: { source: UpdateSource },
): Promise<ListingDTO | null> {
  const parsed = listingInputSchema.partial().parse(input);
  const refs = await prisma.listing.findUnique({
    where: { id }, select: { sectionId: true, skuId: true, profileId: true, etsySectionOverride: true, origin: true },
  });
  if (!refs) return null;
  if (refs.origin === "imported") throw new ImportedListingReadOnlyError();
  await validateListingLinks(parsed, refs);

  const found = await prisma.$transaction(async (tx) => {
    const current = await tx.listing.findUnique({
      where: { id, sectionId: refs.sectionId, skuId: refs.skuId, profileId: refs.profileId, etsySectionOverride: refs.etsySectionOverride },
      select: {
        origin: true,
        syncStatus: true,
        price: true,
        priceMatrix: true,
        priceVaryOn: true,
        lockedGroups: true,
        variations: { select: { propertyName: true, value: true, price: true, isEnabled: true }, orderBy: [{ position: "asc" }, { id: "asc" }] },
        images: { select: { url: true }, orderBy: { rank: "asc" } },
      },
    });
    if (!current) return false;
    if (current.origin === "imported") throw new ImportedListingReadOnlyError();

    const data = buildScalarUpdate(parsed);
    if (current.syncStatus === "synced") data.syncStatus = "dirty";

    if (parsed.variations !== undefined || parsed.priceMatrix !== undefined) {
      assertAtLeastOneEnabled(
        parsed.variations?.map((v) => ({ propertyName: v.propertyName, value: v.value, isEnabled: v.isEnabled ?? true })) ?? current.variations,
        parsed.priceMatrix ?? parsePriceMatrix(current.priceMatrix),
      );
    }

    if (opts.source === "manual") {
      const edited = detectManualEdits(
        {
          price: current.price,
          variations: current.variations,
          priceMatrix: parsePriceMatrix(current.priceMatrix),
          priceVaryOn: parsePriceVaryOn(current.priceVaryOn),
          imageUrls: current.images.map((i) => i.url),
        },
        {
          priceCents: parsed.price === undefined ? undefined : toCents(parsed.price),
          variations: parsed.variations?.map((v) => ({
            propertyName: v.propertyName,
            value: v.value,
            price: v.price == null ? null : toCents(v.price),
          })),
          priceMatrix: parsed.priceMatrix,
          priceVaryOn: parsed.priceVaryOn,
          imageUrls: parsed.images?.map((i) => i.url),
        },
      );
      const locked = parseLockedGroups(current.lockedGroups);
      const merged = [...new Set([...locked, ...edited])];
      if (merged.length !== locked.length) data.lockedGroups = serializeLockedGroups(merged);
    }

    if (parsed.images !== undefined) {
      // Ayni URL'li gorsellerin Etsy kimligini ve Drive baglantisini (driveFileId/source) koru.
      // Drive'a bagli gorselin adresi kendi kimligini icerdigi icin satir ayni kimlikle yeniden yazilir.
      const existing = await tx.listingImage.findMany({
        where: { listingId: id },
        select: { id: true, url: true, etsyImageId: true, driveFileId: true, source: true, colorValue: true },
      });
      const byUrl = new Map(existing.map((e) => [e.url, e]));
      await tx.listingImage.deleteMany({ where: { listingId: id } });
      data.images = {
        create: buildImageRows(parsed.images).map((row) => {
          const prev = byUrl.get(row.url);
          if (prev) byUrl.delete(row.url); // ayni adres iki kez gelirse kimlik yalniz bir satirda yeniden kullanilir
          return {
            ...row,
            ...(prev?.driveFileId ? { id: prev.id } : {}),
            etsyImageId: prev?.etsyImageId ?? null,
            driveFileId: prev?.driveFileId ?? null,
            source: prev?.source ?? "url",
            colorValue: prev?.colorValue ?? null,
          };
        }),
      };
    }
    if (parsed.variations !== undefined) {
      await tx.listingVariation.deleteMany({ where: { listingId: id } });
      data.variations = { create: buildVariationRows(parsed.variations) };
      if (parsed.priceMatrix === undefined) {
        // Toplu duzenleme/formdan gelen varyasyon degisince beden x renk fiyatlari silinmez;
        // yalnizca artik var olmayan degerlere ait satirlar ayiklanir.
        const stored = await tx.listing.findUnique({ where: { id }, select: { priceMatrix: true } });
        const matrix = parsePriceMatrix(stored?.priceMatrix);
        if (matrix.length > 0) {
          const groups: Set<string>[] = [];
          const order: string[] = [];
          for (const v of parsed.variations) {
            let idx = order.indexOf(v.propertyName);
            if (idx < 0) {
              order.push(v.propertyName);
              groups.push(new Set());
              idx = order.length - 1;
            }
            groups[idx].add(v.value);
          }
          const kept = matrix.filter((m) => m.keys.length === groups.length && m.keys.every((k, i) => groups[i].has(k)));
          if (kept.length !== matrix.length) data.priceMatrix = JSON.stringify(kept);
        }
      }
    }

    await tx.listing.update({ where: { id }, data });
    return true;
  });

  return found ? getListing(id) : null;
}

/**
 * Etsy'de uygulamanin olusturdugu ilani yerele baglar. YALNIZCA push kodu cagirir (etsyListingId sunucu-sahiplidir).
 * Yalnizca origin "app" ve etsyListingId henuz bos olan ilanda calisir; Etsy kimligi ile olusturulma zamani birlikte yazilir.
 */
export async function recordEtsyListingCreated(listingId: string, etsyListingId: string | number): Promise<void> {
  const etsyId = String(etsyListingId).trim();
  if (!/^[1-9][0-9]{0,18}$/.test(etsyId)) throw new Error("Invalid Etsy listing ID.");
  const res = await prisma.listing.updateMany({
    where: { id: listingId, origin: "app", etsyListingId: null },
    data: { etsyListingId: etsyId, etsyCreatedAt: new Date() },
  });
  if (res.count !== 1) {
    throw new Error("Cannot save the Etsy ID. Listing missing, imported or already linked.");
  }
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

// --- Toplu duzenleme ---------------------------------------------------------

export type ListListingsFullParams = Omit<ListListingsParams, "skip" | "take"> & {
  take?: number;
};

/** Gorsel ve varyasyonlariyla birlikte tam ilanlar (toplu duzenleme / disa aktarma). Liste gorunumuyle ayni filtreleri alir. */
export async function listListingsFull(params: ListListingsFullParams = {}): Promise<ListingDTO[]> {
  const rows = await prisma.listing.findMany({
    where: buildListWhere(params),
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

// --- Drive'a bagli medya (mockup motoru) --------------------------------------

export type ListingDriveImage = { driveFileId: string; source: "mockup" | "fixed"; altText?: string | null; colorValue?: string | null };

/**
 * Ilanin gorsellerini verilen Drive dosyalariyla (sirayla) degistirir ve videoyu ayarlar.
 * Gorsel adresi dahili kucuk resim yoludur. Daha once "synced" ise "dirty" olur. Ilan yoksa false doner.
 */
export async function replaceListingDriveMedia(
  listingId: string,
  images: readonly ListingDriveImage[],
  videoDriveFileId: string | null,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.listing.findUnique({ where: { id: listingId }, select: { origin: true, syncStatus: true, lockedGroups: true } });
    if (!current) return false;
    if (current.origin === "imported") throw new ImportedListingReadOnlyError();
    // Yeni mockup'lar bilerek uretildi: gorsel kilidi kalkar, ilan gorselleri yeniden profile baglanir.
    const lockedGroups = JSON.stringify(parseJsonArray(current.lockedGroups).filter((g) => g !== "media"));
    await tx.listingImage.deleteMany({ where: { listingId } });
    for (const [i, img] of images.entries()) {
      const id = randomUUID();
      await tx.listingImage.create({
        data: {
          id,
          listingId,
          url: listingImageThumbUrl(id),
          rank: i + 1,
          altText: img.altText ?? null,
          driveFileId: img.driveFileId,
          source: img.source,
          colorValue: img.colorValue ?? null,
        },
      });
    }
    await tx.listing.update({
      where: { id: listingId },
      data: { videoDriveFileId, lockedGroups, ...(current.syncStatus === "synced" ? { syncStatus: "dirty" } : {}) },
    });
    return true;
  });
}

/** Kucuk resim yolu icin: ilan gorselinin Drive dosyasi (yoksa null). */
export async function getListingImageDriveFileId(imageId: string): Promise<string | null> {
  const row = await prisma.listingImage.findUnique({ where: { id: imageId }, select: { driveFileId: true } });
  return row?.driveFileId ?? null;
}

/** Ilan kimligi -> kaynak (app | imported). Yalnizca var olan ilanlar donulur. */
export async function getListingOrigins(ids: string[]): Promise<Map<string, ListingOrigin>> {
  const out = new Map<string, ListingOrigin>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return out;
  const rows = await prisma.listing.findMany({ where: { id: { in: unique } }, select: { id: true, origin: true } });
  for (const r of rows) out.set(r.id, r.origin === "imported" ? "imported" : "app");
  return out;
}

/** Etsy Ads takip anahtari (yalnizca yerel veri; ice aktarilan ilanda da calisir). false = ilan yok. */
export async function setListingAdsEnabled(id: string, adsEnabled: boolean): Promise<boolean> {
  const res = await prisma.listing.updateMany({ where: { id }, data: { adsEnabled } });
  return res.count > 0;
}
