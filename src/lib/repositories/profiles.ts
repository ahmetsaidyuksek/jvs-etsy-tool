import "server-only";
import { prisma } from "@/lib/db";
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
  parseCellOverrides,
  parseColorOptions,
  parseProfileAttributes,
  parseSizeOptions,
  parseSizeGroupPrices,
  sanitizeSizeGroupPrices,
  profileInputSchema,
  type ParsedProfileInput,
  type ProfileDTO,
  type ProfileInput,
  type ProfileListItemDTO,
} from "@/lib/profiles/types";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class ProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfileError";
  }
}

function toDTO(row: ListingProfile): ProfileDTO {
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    description: row.description,
    price: row.price,
    quantity: row.quantity,
    sizeName: row.sizeName,
    sizes: parseSizeOptions(row.sizeOptions),
    colorName: row.colorName,
    colors: parseColorOptions(row.colorOptions),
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
    cellOverrides: parseCellOverrides(row.cellOverrides),
    priceVaryOn: parsePriceVaryOn(row.priceVaryOn),
    sizeGroupPrices: parseSizeGroupPrices(row.sizeGroupPrices),
    baseCostCents: row.baseCostCents,
    buyerShippingCents: row.buyerShippingCents,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Dogrulanmis girdiyi (dolar) veritabani alanlarina (sent, JSON) cevirir. */
function toData(p: ParsedProfileInput): Prisma.ListingProfileUncheckedCreateInput {
  // Silinmis/yeniden adlandirilmis beden veya renklere ait hucre ayarlari atilir.
  const sizeSet = new Set(p.sizes.map((x) => x.value));
  const colorSet = new Set(p.colors.map((x) => x.value));
  return {
    name: p.name,
    isActive: p.isActive,
    description: p.description,
    price: toCents(p.price),
    quantity: p.quantity,
    sizeName: p.sizeName,
    sizeOptions: JSON.stringify(
      p.sizes.map((s) => ({
        value: s.value,
        priceCents: s.price == null ? null : toCents(s.price),
        costCents: s.cost == null ? null : toCents(s.cost),
      })),
    ),
    colorName: p.colorName,
    colorOptions: JSON.stringify(
      p.colors.map((c) => ({
        value: c.value,
        shade: c.shade,
        ...(c.price != null ? { priceCents: toCents(c.price) } : {}),
        ...(c.cost != null ? { costCents: toCents(c.cost) } : {}),
      })),
    ),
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
    cellOverrides: JSON.stringify(
      p.cells
        .filter((c) => (c.price != null || c.cost != null || c.enabled === false) && sizeSet.has(c.size) && colorSet.has(c.color))
        .map((c) => ({
          size: c.size,
          color: c.color,
          priceCents: c.price == null ? null : toCents(c.price),
          costCents: c.cost == null ? null : toCents(c.cost),
          ...(c.enabled === false ? { enabled: false } : {}),
        })),
    ),
    // Verilmeyen (undefined) alanlar yazilmaz: mevcut kip/grup fiyatlari korunur (yeni profilde varsayilan: null / []).
    ...(p.priceVaryOn !== undefined ? { priceVaryOn: p.priceVaryOn } : {}),
    ...(p.sizeGroups !== undefined
      ? {
          sizeGroupPrices: JSON.stringify(
            sanitizeSizeGroupPrices(
              p.sizeGroups.map((g) => ({
                group: g.group,
                priceCents: g.price == null ? null : toCents(g.price),
                costCents: g.cost == null ? null : toCents(g.cost),
              })),
              p.sizes,
            ),
          ),
        }
      : {}),
    baseCostCents: p.baseCost == null ? null : toCents(p.baseCost),
    buyerShippingCents: p.buyerShipping == null ? null : toCents(p.buyerShipping),
    notes: p.notes || null,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

export async function listProfiles(): Promise<ProfileListItemDTO[]> {
  const rows = await prisma.listingProfile.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { listings: true } } },
  });
  return rows.map((r) => ({ ...toDTO(r), listingCount: r._count.listings }));
}

export async function getProfile(id: string): Promise<ProfileDTO | null> {
  const row = await prisma.listingProfile.findUnique({ where: { id } });
  return row ? toDTO(row) : null;
}

/** Kaydedilmeden once: onerilen girdinin (dolar) profil DTO'su. Yayilim onizlemesi icin; hicbir sey yazmaz. */
export async function previewProfileFromInput(id: string, input: ProfileInput): Promise<ProfileDTO | null> {
  const parsed = profileInputSchema.parse(input);
  const row = await prisma.listingProfile.findUnique({ where: { id } });
  if (!row) return null;
  return toDTO({ ...row, ...(toData(parsed) as unknown as Partial<ListingProfile>) } as ListingProfile);
}

export async function createProfile(input: ProfileInput): Promise<ProfileDTO> {
  const parsed = profileInputSchema.parse(input);
  try {
    return toDTO(await prisma.listingProfile.create({ data: toData(parsed) }));
  } catch (err) {
    if (isUniqueViolation(err)) throw new ProfileError("Bu isimde bir profil zaten var.");
    throw err;
  }
}

export async function updateProfile(id: string, input: ProfileInput): Promise<ProfileDTO | null> {
  const parsed = profileInputSchema.parse(input);
  try {
    const before = await prisma.listingProfile.findUnique({ where: { id }, select: { name: true, driveFolderId: true } });
    const row = await prisma.listingProfile.update({ where: { id }, data: toData(parsed) });
    // Profil adi degistiyse Drive klasoru de yeniden adlandirilir (en iyi caba).
    if (before?.driveFolderId && before.name !== row.name) await renameProfileFolder(before.driveFolderId, row.name);
    return toDTO(row);
  } catch (err) {
    if (isUniqueViolation(err)) throw new ProfileError("Bu isimde bir profil zaten var.");
    if (typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2025") return null;
    throw err;
  }
}

/** Profili siler; bagli ilanlar kalir, profileId bosalir. */
export async function deleteProfile(id: string): Promise<boolean> {
  const before = await prisma.listingProfile.findUnique({ where: { id }, select: { driveFolderId: true } });
  const deleted = await prisma.$transaction(async (tx) => {
    await tx.listing.updateMany({ where: { profileId: id }, data: { profileId: null } });
    const res = await tx.listingProfile.deleteMany({ where: { id } });
    return res.count > 0;
  });
  // Drive klasoru COPE tasinir (kalici silme yok; en iyi caba). Medya satirlari cascade ile silinir.
  if (deleted && before?.driveFolderId) await trashProfileFolder(before.driveFolderId);
  return deleted;
}

/** Profili kopyalar: "<ad> (Kopya)", gerekirse "(Kopya 2)"... */
export async function duplicateProfile(id: string): Promise<ProfileDTO | null> {
  const src = await prisma.listingProfile.findUnique({ where: { id } });
  if (!src) return null;
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = src;
  void _id;
  void _c;
  void _u;
  for (let n = 1; n <= 50; n++) {
    const name = `${src.name.slice(0, 66)} (${n === 1 ? "Kopya" : `Kopya ${n}`})`;
    const exists = await prisma.listingProfile.findUnique({ where: { name }, select: { id: true } });
    if (exists) continue;
    // Kopya kendi Drive klasorunu alir; medya kopyalanmaz.
    const row = await prisma.listingProfile.create({ data: { ...rest, driveFolderId: null, name } });
    return toDTO(row);
  }
  throw new ProfileError("Kopya adı üretilemedi.");
}

/** Ice aktarma: ada gore olusturur veya gunceller. Her girdi dogrulanir. */
export async function upsertProfilesByName(
  inputs: ProfileInput[],
): Promise<{ created: number; updated: number }> {
  const parsed = inputs.map((i) => profileInputSchema.parse(i));
  let created = 0;
  let updated = 0;
  await prisma.$transaction(async (tx) => {
    for (const p of parsed) {
      const data = toData(p);
      const existing = await tx.listingProfile.findUnique({ where: { name: p.name }, select: { id: true } });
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
