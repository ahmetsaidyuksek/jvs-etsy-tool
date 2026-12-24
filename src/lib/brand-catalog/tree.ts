import { getBusinessScope } from "@/lib/business-scope";
// Katalog agaci: ana tur -> marka -> model (kullanici yonetir). Yalnizca YEREL veritabani.
import "server-only";
import { prisma } from "@/lib/db";
import { registerCatalogModels } from "./catalog";
import { CatalogError } from "./errors";
import { ensureBrandIdentity } from "./brand-directory";
import { cleanCosts, cleanSizes, cleanUnavailable } from "./model-core";
import { audienceList, toAgeGroup, toGenders, type CatalogStyle } from "./types";
import { flexibleSpecSchema, parseFlexibleSpec, type FlexibleSpec } from "./product-spec";
import { syncModelSuppliers } from "./suppliers";
import type { Prisma } from "@/generated/prisma/client";
import { toPlacementRoles } from "@/lib/mockups/placements";

export const MAX_NAME = 80;
const SAFE_LIST_MAX = 60;

const cleanName = (raw: string): string => raw.trim().replace(/\s+/g, " ");

function parseList(raw: string): string[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, SAFE_LIST_MAX) : [];
  } catch {
    return [];
  }
}

function parseChart(raw: string): CatalogStyle["sizeChart"] {
  try {
    const v = JSON.parse(raw) as Record<string, { width?: unknown; length?: unknown; sleeve?: unknown }>;
    const out: CatalogStyle["sizeChart"] = {};
    for (const [k, r] of Object.entries(v ?? {})) {
      const [w, l, s] = [Number(r?.width), Number(r?.length), Number(r?.sleeve)];
      if ([w, l, s].every(Number.isFinite)) out[k] = { width: w, length: l, sleeve: s };
    }
    return out;
  } catch {
    return {};
  }
}

type ModelRow = {
  id: string;
  code: string;
  name: string;
  kind: string;
  ageGroup: string;
  audience: string;
  printPlaces: string;
  mockupViews: string;
  sizes: string;
  sizeChart: string;
  fabric: string;
  fit: string;
  features: string;
  care: string;
  notes: string;
  taxonomyId: number | null;
  subcategory: { id: string; name: string; taxonomyId: number | null } | null;
  costs: string;
  unavailable: string;
  productSpec: string | null;
  supplierLinks: { supplier: { name: string } }[];
  colors: { colorId: string; color: { name: string } }[];
  brand: { id: string; name: string; category: { id: string; name: string; taxonomyId: number | null } };
};

function toStyle(m: ModelRow): CatalogStyle {
  return {
    key: m.id,
    categoryId: m.brand.category.id,
    category: m.brand.category.name,
    brandId: m.brand.id,
    brand: m.brand.name,
    style: m.code,
    name: m.name,
    kind: m.kind,
    ageGroup: toAgeGroup(m.ageGroup),
    audience: toGenders(audienceList(m.audience)),
    printPlaces: toPlacementRoles(parseList(m.printPlaces)),
    mockupViews: parseList(m.mockupViews),
    garmentType: m.kind,
    fabric: m.fabric,
    fit: m.fit,
    features: m.features,
    care: m.care,
    notes: m.notes,
    sizes: parseList(m.sizes),
    sizeChart: parseChart(m.sizeChart),
    subcategoryId: m.subcategory?.id ?? null,
    subcategory: m.subcategory?.name ?? null,
    taxonomyId: m.taxonomyId ?? m.subcategory?.taxonomyId ?? m.brand.category.taxonomyId ?? null,
    ownTaxonomyId: m.taxonomyId,
    categoryTaxonomyId: m.subcategory?.taxonomyId ?? m.brand.category.taxonomyId,
    costs: cleanCosts(m.costs, parseList(m.sizes)),
    unavailable: cleanUnavailable(m.unavailable, parseList(m.sizes), m.colors.map((c) => c.colorId)),
    colorIds: m.colors.map((c) => c.colorId),
    colorNames: Object.fromEntries(m.colors.map((c) => [c.colorId, c.color.name])),
    productSpec: parseFlexibleSpec(m.productSpec),
    supplierNames: m.supplierLinks.map(l=>l.supplier.name).sort((a,b)=>a.localeCompare(b)),
  };
}

const MODEL_SELECT = {
  id: true,
  code: true,
  name: true,
  kind: true,
  ageGroup: true,
  audience: true,
  printPlaces: true,
  mockupViews: true,
  sizes: true,
  sizeChart: true,
  fabric: true,
  fit: true,
  features: true,
  care: true,
  notes: true,
  taxonomyId: true,
  subcategory: { select: { id: true, name: true, taxonomyId: true } },
  costs: true,
  unavailable: true,
  productSpec: true,
  supplierLinks: { select: { supplier: { select: { name: true } } } },
  colors: { select: { colorId: true, color: { select: { name: true } } } },
  brand: { select: { id: true, name: true, category: { select: { id: true, name: true, taxonomyId: true } } } },
} as const;

export async function getCatalogStyle(key: string | null | undefined): Promise<CatalogStyle | null> {
  if (!key) return null;
  const m = await prisma.catalogModel.findUnique({ where: { id: key }, select: MODEL_SELECT });
  return m ? toStyle(m) : null;
}

/** Tum modeller (ana tur, marka, model sirasiyla). */
export async function listCatalogStyles(): Promise<CatalogStyle[]> {
  const rows = await prisma.catalogModel.findMany({
    select: MODEL_SELECT,
    orderBy: [{ brand: { category: { sortOrder: "asc" } } }, { brand: { sortOrder: "asc" } }, { sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(toStyle);
}

/** Sunucuda sablon cozumu oncesi: modelleri esitzamanli kayda yukler (findStyle). */
export async function loadCatalogRegistry(): Promise<CatalogStyle[]> {
  const list = await listCatalogStyles();
  registerCatalogModels(list);
  return list;
}

export type CategoryCard = { id: string; name: string; taxonomyId: number | null; brands: number; models: number; brandNames: string[]; subcategories: number };

export async function listCategories(): Promise<CategoryCard[]> {
  const rows = await prisma.catalogCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { subcategories: true } }, brands: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { name: true, _count: { select: { models: true } } } } },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    taxonomyId: r.taxonomyId,
    brands: r.brands.length,
    subcategories: r._count.subcategories,
    models: r.brands.reduce((a, b) => a + b._count.models, 0),
    brandNames: r.brands.map((b) => b.name).slice(0, 6),
  }));
}

/** Kartta gosterilen renk noktalari (ana listeden; ilk birkaci). */
export type Swatch = { name: string; hex: string | null };
export type ModelCard = CatalogStyle & { colorCount: number; swatches: Swatch[] };
export type BrandWithModels = { id: string; name: string; models: ModelCard[] };

const SWATCHES = 10;

/** Modellerin renk sayisi ve ilk renk noktalari (ana liste sirasiyla). */
async function modelColorInfo(ids: readonly string[]): Promise<Map<string, { count: number; swatches: Swatch[] }>> {
  const out = new Map<string, { count: number; swatches: Swatch[] }>();
  if (ids.length === 0) return out;
  const links = await prisma.catalogModelColor.findMany({ where: { modelId: { in: [...ids] } }, select: { modelId: true, color: { select: { name: true, hex: true, rank: true } } } });
  links.sort((a, b) => a.color.rank - b.color.rank);
  for (const l of links) {
    const cur = out.get(l.modelId) ?? { count: 0, swatches: [] };
    cur.count++;
    if (cur.swatches.length < SWATCHES) cur.swatches.push({ name: l.color.name, hex: l.color.hex });
    out.set(l.modelId, cur);
  }
  return out;
}

export async function getCategoryTree(categoryId: string): Promise<{ id: string; name: string; taxonomyId: number | null; brands: BrandWithModels[] } | null> {
  const cat = await prisma.catalogCategory.findUnique({
    where: { id: categoryId },
    include: {
      brands: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        include: { models: { select: MODEL_SELECT, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
      },
    },
  });
  if (!cat) return null;
  const info = await modelColorInfo(cat.brands.flatMap((b) => b.models.map((m) => m.id)));
  const card = (m: ModelRow): ModelCard => ({ ...toStyle(m), colorCount: info.get(m.id)?.count ?? 0, swatches: info.get(m.id)?.swatches ?? [] });
  return { id: cat.id, name: cat.name, taxonomyId: cat.taxonomyId, brands: cat.brands.map((b) => ({ id: b.id, name: b.name, models: b.models.map(card) })) };
}

/** Marka sayfasi: marka, ana turu ve model kartlari. */
export async function getBrandView(brandId: string): Promise<{ id: string; name: string; category: { id: string; name: string; taxonomyId: number | null }; models: ModelCard[] } | null> {
  const b = await prisma.catalogBrand.findUnique({
    where: { id: brandId },
    include: { category: { select: { id: true, name: true, taxonomyId: true } }, models: { select: MODEL_SELECT, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
  });
  if (!b) return null;
  const info = await modelColorInfo(b.models.map((m) => m.id));
  return { id: b.id, name: b.name, category: b.category, models: b.models.map((m) => ({ ...toStyle(m), colorCount: info.get(m.id)?.count ?? 0, swatches: info.get(m.id)?.swatches ?? [] })) };
}

function nameOrThrow(raw: string): string {
  const n = cleanName(raw);
  if (!n || [...n].length > MAX_NAME) throw new CatalogError("ctlg.err.name", { max: MAX_NAME });
  return n;
}

const nextOrder = (max: number | null | undefined) => (max ?? 0) + 1;

export async function createCategory(rawName: string): Promise<string> {
  const name = nameOrThrow(rawName);
  if (await prisma.catalogCategory.findFirst({ where: { name } })) throw new CatalogError("ctlg.err.exists", { name });
  const agg = await prisma.catalogCategory.aggregate({ _max: { sortOrder: true } });
  return (await prisma.catalogCategory.create({ data: { name, sortOrder: nextOrder(agg._max.sortOrder) } })).id;
}

/** Create a local product type only when the owner imports an Etsy node.
 * Never relabel or replace an existing catalog or its brands/models. */
export async function importTaxonomyCategory(node: { id: number; name: string }) {
  const select = { id: true, name: true, taxonomyId: true } as const;
  const base = nameOrThrow([...cleanName(node.name)].slice(0, MAX_NAME).join(""));
  for (let attempt = 0; attempt < 10; attempt++) {
    const already = await prisma.catalogCategory.findFirst({ where: { taxonomyId: node.id }, select });
    if (already) return already;
    const suffix = attempt === 0 ? "" : attempt === 1 ? ` (#${node.id})` : ` (#${node.id}-${attempt})`;
    const name = [...base].slice(0, MAX_NAME - suffix.length).join("") + suffix;
    if (await prisma.catalogCategory.findFirst({ where: { name }, select: { id: true } })) continue;
    try {
      const agg = await prisma.catalogCategory.aggregate({ _max: { sortOrder: true } });
      return await prisma.catalogCategory.create({ data: { name, taxonomyId: node.id, sortOrder: nextOrder(agg._max.sortOrder) }, select });
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && err.code === "P2002")) throw err;
    }
  }
  throw new CatalogError("ctlg.err.exists", { name: base });
}

export async function renameCategory(id: string, rawName: string): Promise<void> {
  const name = nameOrThrow(rawName);
  if (await prisma.catalogCategory.findFirst({ where: { name, id: { not: id } } })) throw new CatalogError("ctlg.err.exists", { name });
  await prisma.catalogCategory.update({ where: { id }, data: { name } });
}

/** Silinen modellerin renkleri ve profillerdeki model baglantilari temizlenir. */
async function cleanupModels(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.catalogModelColor.deleteMany({ where: { modelId: { in: [...ids] } } });
  await prisma.listingProfile.updateMany({ where: { catalogStyle: { in: [...ids] } }, data: { catalogStyle: null } });
}

export async function deleteCategory(id: string): Promise<void> {
  await assertCatalogEditable();
  const ids = (await prisma.catalogModel.findMany({ where: { brand: { categoryId: id } }, select: { id: true } })).map((m) => m.id);
  await cleanupModels(ids);
  await prisma.catalogCategory.deleteMany({ where: { id } });
}

export async function createBrand(categoryId: string, rawName: string): Promise<string> {
  const name = nameOrThrow(rawName);
  if (!(await prisma.catalogCategory.findUnique({ where: { id: categoryId } }))) throw new CatalogError("ctlg.err.notFound");
  if (await prisma.catalogBrand.findFirst({ where: { categoryId, name } })) throw new CatalogError("ctlg.err.exists", { name });
  const agg = await prisma.catalogBrand.aggregate({ where: { categoryId }, _max: { sortOrder: true } });
  const identity = await ensureBrandIdentity(name);
  return (await prisma.catalogBrand.create({ data: { categoryId, name: identity?.name ?? name, identityId: identity?.id ?? null, sortOrder: nextOrder(agg._max.sortOrder) } })).id;
}

export async function renameBrand(id: string, rawName: string): Promise<void> {
  const name = nameOrThrow(rawName);
  const b = await prisma.catalogBrand.findUnique({ where: { id } });
  if (!b) throw new CatalogError("ctlg.err.notFound");
  if (await prisma.catalogBrand.findFirst({ where: { categoryId: b.categoryId, name, id: { not: id } } })) throw new CatalogError("ctlg.err.exists", { name });
  const identity = await ensureBrandIdentity(name);
  await prisma.catalogBrand.update({ where: { id }, data: { name: identity?.name ?? name, identityId: identity?.id ?? null } });
}

export async function deleteBrand(id: string): Promise<void> {
  await assertCatalogEditable();
  const ids = (await prisma.catalogModel.findMany({ where: { brandId: id }, select: { id: true } })).map((m) => m.id);
  await cleanupModels(ids);
  await prisma.catalogBrand.deleteMany({ where: { id } });
}

export type ModelInput = {
  code?: string;
  name: string;
  kind?: string;
  ageGroup?: string;
  audience?: string[];
  printPlaces?: string[];
  mockupViews?: string[];
  sizes?: string[];
  sizeChart?: CatalogStyle["sizeChart"];
  fabric?: string;
  fit?: string;
  features?: string;
  care?: string;
  notes?: string;
  /** Etsy kategorisi; null = ana turun varsayilani */
  taxonomyId?: number | null;
  /** Beden basina maliyet (USD) */
  costs?: Record<string, number>;
  /** Modelin renkleri (ana liste kimlikleri). Verilirse modelin renk secimi bununla DEGISTIRILIR. */
  colorIds?: string[];
  /** Olmayan beden-renk kombinasyonlari ("S|<colorId>") */
  unavailable?: string[];
  productSpec?: FlexibleSpec | null;
  supplierNames?: string[];
};

const short = (v: string | undefined, max: number) => (v ?? "").trim().slice(0, max);
/** Kisa etiket listesi: kirpilmis, tekrarsiz (buyuk/kucuk harf), en fazla 12 x 40 karakter. */
const shortList = (v: readonly string[] | undefined): string[] => {
  const out: string[] = [];
  for (const raw of v ?? []) {
    const x = raw.trim().replace(/s+/g, " ").slice(0, 40);
    if (x && !out.some((o) => o.toLocaleLowerCase("tr") === x.toLocaleLowerCase("tr"))) out.push(x);
  }
  return out.slice(0, 12);
};

function modelData(input: ModelInput, colorIds: readonly string[]) {
  const sizes = cleanSizes(input.sizes ?? []);
  if(input.productSpec && !flexibleSpecSchema.safeParse(input.productSpec).success) throw new CatalogError("ctlg.flex.invalid");
  const chart = Object.fromEntries(Object.entries(input.sizeChart ?? {}).filter(([k]) => sizes.includes(k)).slice(0, SAFE_LIST_MAX));
  return {
    code: short(input.code, 40),
    name: nameOrThrow(input.name),
    kind: short(input.kind, 60),
    ageGroup: toAgeGroup(input.ageGroup),
    audience: JSON.stringify(toGenders(input.audience ?? [])),
    printPlaces: JSON.stringify(shortList(input.printPlaces)),
    mockupViews: JSON.stringify(shortList(input.mockupViews)),
    sizes: JSON.stringify(sizes),
    sizeChart: JSON.stringify(chart),
    fabric: short(input.fabric, 500),
    fit: short(input.fit, 120),
    features: short(input.features, 2000),
    care: short(input.care, 500),
    notes: short(input.notes, 2000),
    taxonomyId: input.taxonomyId && input.taxonomyId > 0 ? Math.round(input.taxonomyId) : null,
    costs: JSON.stringify(cleanCosts(input.costs ?? {}, sizes)),
    unavailable: JSON.stringify(cleanUnavailable(input.unavailable ?? [], sizes, colorIds)),
    ...(input.productSpec !== undefined ? {productSpec: input.productSpec === null ? null : JSON.stringify(flexibleSpecSchema.parse(input.productSpec))} : {}),
  };
}

/** Ana listede olan kimlikler (sira korunur, tekrar atilir). */
async function validColorIds(ids: readonly string[] | undefined): Promise<string[] | null> {
  if (!ids) return null;
  const uniq = [...new Set(ids)];
  if (uniq.length === 0) return [];
  const rows = await prisma.mockupColor.findMany({ where: { id: { in: uniq } }, select: { id: true } });
  const ok = new Set(rows.map((r) => r.id));
  return uniq.filter((id) => ok.has(id)).slice(0, 120);
}

// A restricted selection is a partial view. Editing through it would
// silently remove hidden colors or supplier links in a shared catalog.
async function assertCatalogEditable() {
  const { grants } = await getBusinessScope();
  if (grants?.CatalogModel || grants?.MockupColor || grants?.CatalogSupplier) throw new CatalogError("ctlg.err.notFound");
}

async function setModelColors(tx: Prisma.TransactionClient, modelId: string, ids: readonly string[]): Promise<void> {
  await tx.catalogModelColor.deleteMany({ where: { modelId, colorId: { notIn: [...ids] } } });
  const have = new Set((await tx.catalogModelColor.findMany({ where: { modelId }, select: { colorId: true } })).map((r) => r.colorId));
  const add = ids.filter((id) => !have.has(id));
  if (add.length) await tx.catalogModelColor.createMany({ data: add.map((colorId) => ({ modelId, colorId })) });
}

export async function createModel(brandId: string, input: ModelInput, subcategoryId: string | null = null): Promise<string> {
  await assertCatalogEditable();
  const brand = await prisma.catalogBrand.findUnique({ where: { id: brandId }, select: { categoryId: true } });
  if (!brand) throw new CatalogError("ctlg.err.notFound");
  if (subcategoryId && !await prisma.catalogSubcategory.findFirst({ where: { id: subcategoryId, categoryId: brand.categoryId }, select: { id: true } })) throw new CatalogError("ctlg.err.notFound");
  const colorIds = (await validColorIds(input.colorIds)) ?? [];
  const agg = await prisma.catalogModel.aggregate({ where: { brandId }, _max: { sortOrder: true } });
  return prisma.$transaction(async tx=>{
    const id = (await tx.catalogModel.create({ data: { brandId, subcategoryId, ...modelData(input, colorIds), sortOrder: nextOrder(agg._max.sortOrder) } })).id;
    if (colorIds.length) await setModelColors(tx,id,colorIds);
    if(input.supplierNames) await syncModelSuppliers(tx,id,input.supplierNames);
    return id;
  });
}

export async function updateModel(id: string, input: ModelInput): Promise<void> {
  await assertCatalogEditable();
  if (!(await prisma.catalogModel.findUnique({ where: { id } }))) throw new CatalogError("ctlg.err.notFound");
  const given = await validColorIds(input.colorIds);
  const colorIds = given ?? (await prisma.catalogModelColor.findMany({ where: { modelId: id }, select: { colorId: true } })).map((r) => r.colorId);
  // Kombinasyonlar verilmezse mevcutlar korunur (yeni beden/renk listesine gore temizlenir).
  const unavailable = input.unavailable ?? JSON.parse((await prisma.catalogModel.findUnique({ where: { id }, select: { unavailable: true } }))?.unavailable ?? "[]");
  await prisma.$transaction(async tx=>{
    await tx.catalogModel.update({ where: { id }, data: modelData({ ...input, unavailable }, colorIds) });
    if (given) await setModelColors(tx,id,given);
    if(input.supplierNames) await syncModelSuppliers(tx,id,input.supplierNames);
  });
}

/** Model sayfasindaki tablo: olmayan beden-renk kombinasyonlari. */
export async function setModelUnavailable(id: string, list: readonly string[]): Promise<string[]> {
  await assertCatalogEditable();
  const style = await getCatalogStyle(id);
  if (!style) throw new CatalogError("ctlg.err.notFound");
  const clean = cleanUnavailable([...list], style.sizes, style.colorIds ?? []);
  await prisma.catalogModel.update({ where: { id }, data: { unavailable: JSON.stringify(clean) } });
  return clean;
}

/** Model sayfasi: beden basina maliyet. */
export async function setModelCosts(id: string, costs: Record<string, number>): Promise<void> {
  await assertCatalogEditable();
  const style = await getCatalogStyle(id);
  if (!style) throw new CatalogError("ctlg.err.notFound");
  await prisma.catalogModel.update({ where: { id }, data: { costs: JSON.stringify(cleanCosts(costs, style.sizes)) } });
}

/** Ana turun varsayilan Etsy kategorisi (null = yok). */
export async function setCategoryTaxonomy(id: string, taxonomyId: number | null): Promise<void> {
  if (!(await prisma.catalogCategory.findUnique({ where: { id } }))) throw new CatalogError("ctlg.err.notFound");
  await prisma.catalogCategory.update({ where: { id }, data: { taxonomyId: taxonomyId && taxonomyId > 0 ? Math.round(taxonomyId) : null } });
}

export async function deleteModel(id: string): Promise<void> {
  await assertCatalogEditable();

  await cleanupModels([id]);
  await prisma.catalogModel.deleteMany({ where: { id } });
}

/** Modelin Etsy kategorisi (null = ana turun varsayilani). */
export async function setModelTaxonomy(id: string, taxonomyId: number | null): Promise<void> {
  await assertCatalogEditable();
  if (!(await prisma.catalogModel.findUnique({ where: { id } }))) throw new CatalogError("ctlg.err.notFound");
  await prisma.catalogModel.update({ where: { id }, data: { taxonomyId: taxonomyId && taxonomyId > 0 ? Math.round(taxonomyId) : null } });
}
