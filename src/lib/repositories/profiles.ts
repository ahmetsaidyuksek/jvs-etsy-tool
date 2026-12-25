import { invalidateShopData } from "@/lib/scoped-data";
import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma, sharedPrisma } from "@/lib/db";
import type { ListingProfile, Prisma } from "@/generated/prisma/client";
import {
  parseJsonArray,
  parsePriceVaryOn,
  toCents,
  type DimensionUnit,
  type WeightUnit,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";
import { parsePersonalizationConfig } from "@/lib/personalization";
import { renameProfileFolder, trashProfileFolder } from "@/lib/profile-media/service";
import {
  parseProfileAttributes,
  profileInputSchema,
  type ParsedProfileInput,
  type ProfileDTO,
  type ProfileInput,
  type ProfileListItemDTO,
} from "@/lib/profiles/types";
import {
  isLegacyLossy,
  legacyToModel,
  modelToLegacyColumns,
  rowToLegacyView,
  rowToModel,
  type LegacyVariations,
} from "@/lib/variations/legacy";
import { serializeVariationModel } from "@/lib/variations/model";
import { inputToModel, variationsInputSchema } from "@/lib/variations/schema";
import type { VariationModel } from "@/lib/variations/types";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class ProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfileError";
  }
}

function toDTO(row: ListingProfile): ProfileDTO {
  // Gercek kaynak genel modeldir (variationsJson; bos ise eski sutunlardan turetilir).
  // sizes/colors/cellOverrides/priceVaryOn onun eski iki eksenli gorunumudur.
  const legacy = rowToLegacyView(row);
  return {
    ...("shopChoiceRequired" in row && row.shopChoiceRequired === true ? { shopChoiceRequired: true } : {}),
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    titleTemplate: row.titleTemplate,
    description: row.description,
    price: row.price,
    quantity: row.quantity,
    sizeName: legacy.sizeName,
    sizes: legacy.sizes,
    colorName: legacy.colorName,
    colors: legacy.colors,
    taxonomyId: row.taxonomyId,
    shippingProfileId: row.shippingProfileId,
    returnPolicyId: row.returnPolicyId,
    readinessStateId: row.readinessStateId,
    productionPartnerIds: parseJsonArray(row.productionPartnerIds),
    materials: parseJsonArray(row.materials),
    whoMade: row.whoMade as WhoMade,
    whenMade: row.whenMade as WhenMade,
    isDigital: row.isDigital,
    isSupply: row.isSupply,
    tags: parseJsonArray(row.tags),
    styles: parseJsonArray(row.styles),
    itemWeight: row.itemWeight,
    itemLength: row.itemLength,
    itemWidth: row.itemWidth,
    itemHeight: row.itemHeight,
    itemWeightUnit: row.itemWeightUnit as WeightUnit | null,
    itemDimensionsUnit: row.itemDimensionsUnit as DimensionUnit | null,
    shouldAutoRenew: row.shouldAutoRenew,
    isTaxable: row.isTaxable,
    attributes: parseProfileAttributes(row.attributes),
    personalization: parsePersonalizationConfig(row.personalization),
    cellOverrides: legacy.cellOverrides,
    priceVaryOn: parsePriceVaryOn(legacy.priceVaryOn),
    variationModel: rowToModel(row),
    baseCostCents: row.baseCostCents,
    buyerShippingCents: row.buyerShippingCents,
    notes: row.notes,
    catalogStyle: row.catalogStyle,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type VariationColumns = Pick<
  Prisma.ListingProfileUncheckedCreateInput,
  "variationsJson" | "sizeName" | "sizeOptions" | "colorName" | "colorOptions" | "cellOverrides" | "priceVaryOn" | "sizeGroupPrices"
>;

/**
 * Girdiden genel model + eski sutun aynalari. `existing` varsa, verilmeyen (undefined) eski alanlar (kip)
 * mevcut degerden alinir. `p.variations` (genel girdi) verilirse eski alanlar yok sayilir.
 */
function variationColumns(p: ParsedProfileInput, existing?: ListingProfile): VariationColumns {
  let model: VariationModel;
  if (p.variations) {
    model = inputToModel(p.variations);
  } else {
    // Eski (2 eksenli) form 3. varyasyonu gosteremez; sessizce silmek yerine reddet.
    if (existing && isLegacyLossy(rowToModel(existing))) {
      throw new ProfileError("Use the new editor for profiles with three variations.");
    }
    const prevLegacy: LegacyVariations | null = existing ? rowToLegacyView(existing) : null;
    const legacy: LegacyVariations = {
      sizeName: p.sizeName,
      sizes: p.sizes.map((s) => ({
        value: s.value,
        priceCents: s.price == null ? null : toCents(s.price),
        costCents: s.cost == null ? null : toCents(s.cost),
      })),
      colorName: p.colorName,
      colors: p.colors.map((c) => ({
        value: c.value,
        shade: c.shade,
        ...(c.price != null ? { priceCents: toCents(c.price) } : {}),
        ...(c.cost != null ? { costCents: toCents(c.cost) } : {}),
      })),
      cellOverrides: p.cells
        .filter((c) => c.price != null || c.cost != null || c.enabled === false)
        .map((c) => ({
          size: c.size,
          color: c.color,
          priceCents: c.price == null ? null : toCents(c.price),
          costCents: c.cost == null ? null : toCents(c.cost),
          ...(c.enabled === false ? { enabled: false } : {}),
        })),
      // Verilmeyen (undefined) alanlar yazilmaz: mevcut kip korunur (yeni profilde varsayilan: null).
      priceVaryOn: p.priceVaryOn !== undefined ? p.priceVaryOn : (prevLegacy?.priceVaryOn ?? null),
    };
    model = legacyToModel(legacy);
  }
  return {
    variationsJson: serializeVariationModel(model),
    ...modelToLegacyColumns(model, { sizeName: p.sizeName, colorName: p.colorName }),
  };
}

/** Dogrulanmis girdiyi (dolar) veritabani alanlarina (sent, JSON) cevirir. */
function toData(p: ParsedProfileInput, existing?: ListingProfile): Prisma.ListingProfileUncheckedCreateInput {
  return {
    name: p.name,
    isActive: p.isActive,
    titleTemplate: p.titleTemplate,
    description: p.description,
    price: toCents(p.price),
    quantity: p.quantity,
    ...variationColumns(p, existing),
    taxonomyId: p.taxonomyId ?? null,
    shippingProfileId: p.shippingProfileId ?? null,
    returnPolicyId: p.returnPolicyId ?? null,
    readinessStateId: p.readinessStateId ?? null,
    productionPartnerIds: JSON.stringify(p.productionPartnerIds),
    materials: JSON.stringify(p.materials),
    whoMade: p.whoMade,
    whenMade: p.whenMade,
    isDigital: p.isDigital,
    isSupply: p.isSupply,
    tags: JSON.stringify(p.tags),
    styles: JSON.stringify(p.styles),
    itemWeight: p.itemWeight ?? null,
    itemLength: p.itemLength ?? null,
    itemWidth: p.itemWidth ?? null,
    itemHeight: p.itemHeight ?? null,
    itemWeightUnit: p.itemWeightUnit ?? null,
    itemDimensionsUnit: p.itemDimensionsUnit ?? null,
    shouldAutoRenew: p.shouldAutoRenew,
    isTaxable: p.isTaxable,
    attributes: JSON.stringify(p.attributes),
    personalization: JSON.stringify(p.personalization),
    baseCostCents: p.baseCost == null ? null : toCents(p.baseCost),
    buyerShippingCents: p.buyerShipping == null ? null : toCents(p.buyerShipping),
    notes: p.notes || null,
    // undefined = mevcut deger korunur (eski dosyalar/formlar); null = temizle
    catalogStyle: p.catalogStyle === undefined ? (existing?.catalogStyle ?? null) : p.catalogStyle,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

export async function listProfiles(client = prisma): Promise<ProfileListItemDTO[]> {
  const rows = await client.listingProfile.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { listings: true } } },
  });
  return rows.map((r) => ({ ...toDTO(r), listingCount: r._count.listings }));
}

export async function getProfile(id: string, client = prisma): Promise<ProfileDTO | null> {
  const row = await client.listingProfile.findUnique({ where: { id } });
  return row ? toDTO(row) : null;
}

/** Kaydedilmeden once: onerilen girdinin (dolar) profil DTO'su. Yayilim onizlemesi icin; hicbir sey yazmaz. */
export async function previewProfileFromInput(id: string, input: ProfileInput): Promise<ProfileDTO | null> {
  const parsed = profileInputSchema.parse(input);
  const row = await sharedPrisma.listingProfile.findUnique({ where: { id } });
  if (!row) return null;
  return toDTO({ ...row, ...(toData(parsed, row) as unknown as Partial<ListingProfile>) } as ListingProfile);
}

/** Katalog model kimligi veritabaninda yoksa (silinmis/bilinmeyen) baglanti temizlenir. */
async function withKnownCatalog<T extends ParsedProfileInput>(p: T): Promise<T> {
  if (!p.catalogStyle) return p;
  const ok = await prisma.catalogModel.findUnique({ where: { id: p.catalogStyle }, select: { id: true } });
  return ok ? p : { ...p, catalogStyle: null };
}

export async function createProfile(input: ProfileInput): Promise<ProfileDTO> {
  const parsed = await withKnownCatalog(profileInputSchema.parse(input));
  try {
    const scope = await getBusinessScope();
    const { shop, workspaceId } = scope;
    const data = toData(parsed);
    const overrides = JSON.stringify({
      shippingProfileId: data.shippingProfileId, returnPolicyId: data.returnPolicyId,
      readinessStateId: data.readinessStateId, productionPartnerIds: data.productionPartnerIds,
    });
    if (shop?.source === "managed") {
      Object.assign(data, { shippingProfileId: null, returnPolicyId: null, readinessStateId: null, productionPartnerIds: "[]" });
    }
    const created = await prisma.$transaction(async tx => {
      const row = await tx.listingProfile.create({ data });
      if (shop?.source === "managed") {
        await tx.shopProfileConfig.create({ data: { workspaceId, shopRecordId: shop.id, profileId: row.id, overrides } });
      }
      return row;
    });
    invalidateShopData(scope);
    return toDTO(await prisma.listingProfile.findUniqueOrThrow({ where: { id: created.id } }));
  } catch (err) {
    if (isUniqueViolation(err)) throw new ProfileError("A profile with this name already exists.");
    throw err;
  }
}

export async function updateProfile(id: string, input: ProfileInput): Promise<ProfileDTO | null> {
  const parsed = await withKnownCatalog(profileInputSchema.parse(input));
  try {
    const before = await sharedPrisma.listingProfile.findUnique({ where: { id } });
    const scope = await getBusinessScope();
    if (!scope.shop || !before || scope.shop.id !== before.homeShopId) return null;
    const data = toData(parsed, before);
    const { workspaceId, shop } = scope;
    if (shop.source === "managed") {
      // The base template must never retain a second shop's Etsy policy IDs.
      const where = { workspaceId, shopRecordId: shop.id, profileId: id };
      const config = await prisma.shopProfileConfig.findFirst({ where });
      const overrides = JSON.stringify({
        ...(config ? JSON.parse(config.overrides) : {}),
        shippingProfileId: data.shippingProfileId, returnPolicyId: data.returnPolicyId,
        readinessStateId: data.readinessStateId, productionPartnerIds: data.productionPartnerIds,
      });
      Object.assign(data, { shippingProfileId: null, returnPolicyId: null, readinessStateId: null, productionPartnerIds: "[]" });
      await prisma.$transaction(async tx => {
        await tx.listingProfile.update({ where: { id }, data });
        await tx.shopProfileConfig.upsert({
          where: { workspaceId_shopRecordId_profileId: where }, create: { ...where, overrides }, update: { overrides },
        });
      });
      invalidateShopData(scope);
    } else {
      await prisma.listingProfile.update({ where: { id }, data });
    }
    const row = await prisma.listingProfile.findUniqueOrThrow({ where: { id } });
    // Profil adi degistiyse Drive klasoru de yeniden adlandirilir (en iyi caba).
    if (before?.driveFolderId && before.name !== row.name) await renameProfileFolder(before.driveFolderId, row.name);
    return toDTO(row);
  } catch (err) {
    if (isUniqueViolation(err)) throw new ProfileError("A profile with this name already exists.");
    if (typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2025") return null;
    throw err;
  }
}

/** Database guards reject deletion while a shop still references this template. */
export async function deleteProfile(id: string): Promise<boolean> {
  const before = await sharedPrisma.listingProfile.findUnique({ where: { id }, select: { driveFolderId: true } });
  const deleted = (await sharedPrisma.listingProfile.deleteMany({ where: { id } })).count > 0;
  // Drive klasoru COPE tasinir (kalici silme yok; en iyi caba). Medya satirlari cascade ile silinir.
  if (deleted && before?.driveFolderId) await trashProfileFolder(before.driveFolderId);
  return deleted;
}

/** Ice aktarma: ada gore olusturur veya gunceller. Her girdi dogrulanir. */
export async function upsertProfilesByName(
  inputs: ProfileInput[],
): Promise<{ created: number; updated: number }> {
  const parsed = await Promise.all(inputs.map((i) => withKnownCatalog(profileInputSchema.parse(i))));
  let created = 0;
  let updated = 0;
  await sharedPrisma.$transaction(async (tx) => {
    for (const p of parsed) {
      const existing = await tx.listingProfile.findFirst({ where: { name: p.name } });
      const data = toData(p, existing ?? undefined);
      if (existing) {
        await tx.listingProfile.update({ where: { id: existing.id }, data });
        updated++;
      } else {
        await tx.listingProfile.create({ data });
        created++;
      }
    }
  });
  return { created, updated };
}

/** Ice aktarma onizlemesi icin: mevcut profil adlari. */
export async function existingProfileNames(names: string[]): Promise<Set<string>> {
  if (names.length === 0) return new Set();
  const rows = await prisma.listingProfile.findMany({ where: { name: { in: names } }, select: { name: true } });
  return new Set(rows.map((r) => r.name));
}

/**
 * Yalnizca varyasyonlari yazar (Katalog: "Modellerden guncelle"). Girdi DOLAR (variationsInputSchema); dogrulanir.
 * Diger profil alanlarina dokunmaz. Doner: guncellenmis profil ya da null.
 */
export async function setProfileVariations(id: string, variations: ProfileInput["variations"],baseCost?:number|null): Promise<ProfileDTO | null> {
  const before = await sharedPrisma.listingProfile.findUnique({ where: { id } });
  if (!before || !variations) return null;
  const parsed = variationsInputSchema.safeParse(variations);
  if (!parsed.success) throw new ProfileError(parsed.error.issues[0]?.message ?? "Invalid variations.");
  const model = inputToModel(parsed.data);
  const row = await prisma.listingProfile.update({
    where: { id },
    data: { variationsJson: serializeVariationModel(model), ...modelToLegacyColumns(model, { sizeName: before.sizeName, colorName: before.colorName }),...(baseCost!==undefined?{baseCostCents:baseCost===null?null:toCents(baseCost)}:{}) },
  });
  return toDTO(row);
}
