// Katalog agaci: ana tur -> marka -> model (kullanici yonetir). Yalnizca YEREL veritabani.
import "server-only";
import { prisma } from "@/lib/db";
import { registerCatalogModels } from "./catalog";
import { CatalogError } from "./errors";
import type { CatalogStyle } from "./types";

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
  audience: string;
  sizes: string;
  sizeChart: string;
  fabric: string;
  fit: string;
  features: string;
  care: string;
  notes: string;
  brand: { id: string; name: string; category: { id: string; name: string } };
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
    audience: m.audience,
    garmentType: m.kind,
    fabric: m.fabric,
    fit: m.fit,
    features: m.features,
    care: m.care,
    notes: m.notes,
    sizes: parseList(m.sizes),
    sizeChart: parseChart(m.sizeChart),
  };
}

const MODEL_SELECT = {
  id: true,
  code: true,
  name: true,
  kind: true,
  audience: true,
  sizes: true,
  sizeChart: true,
  fabric: true,
  fit: true,
  features: true,
  care: true,
  notes: true,
  brand: { select: { id: true, name: true, category: { select: { id: true, name: true } } } },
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

export type CategoryCard = { id: string; name: string; brands: number; models: number; brandNames: string[] };

export async function listCategories(): Promise<CategoryCard[]> {
  const rows = await prisma.catalogCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { brands: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { name: true, _count: { select: { models: true } } } } },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    brands: r.brands.length,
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

export async function getCategoryTree(categoryId: string): Promise<{ id: string; name: string; brands: BrandWithModels[] } | null> {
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
  return { id: cat.id, name: cat.name, brands: cat.brands.map((b) => ({ id: b.id, name: b.name, models: b.models.map(card) })) };
}

/** Marka sayfasi: marka, ana turu ve model kartlari. */
export async function getBrandView(brandId: string): Promise<{ id: string; name: string; category: { id: string; name: string }; models: ModelCard[] } | null> {
  const b = await prisma.catalogBrand.findUnique({
    where: { id: brandId },
    include: { category: { select: { id: true, name: true } }, models: { select: MODEL_SELECT, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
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
  const ids = (await prisma.catalogModel.findMany({ where: { brand: { categoryId: id } }, select: { id: true } })).map((m) => m.id);
  await cleanupModels(ids);
  await prisma.catalogCategory.deleteMany({ where: { id } });
}

export async function createBrand(categoryId: string, rawName: string): Promise<string> {
  const name = nameOrThrow(rawName);
  if (!(await prisma.catalogCategory.findUnique({ where: { id: categoryId } }))) throw new CatalogError("ctlg.err.notFound");
  if (await prisma.catalogBrand.findFirst({ where: { categoryId, name } })) throw new CatalogError("ctlg.err.exists", { name });
  const agg = await prisma.catalogBrand.aggregate({ where: { categoryId }, _max: { sortOrder: true } });
  return (await prisma.catalogBrand.create({ data: { categoryId, name, sortOrder: nextOrder(agg._max.sortOrder) } })).id;
}

export async function renameBrand(id: string, rawName: string): Promise<void> {
  const name = nameOrThrow(rawName);
  const b = await prisma.catalogBrand.findUnique({ where: { id } });
  if (!b) throw new CatalogError("ctlg.err.notFound");
  if (await prisma.catalogBrand.findFirst({ where: { categoryId: b.categoryId, name, id: { not: id } } })) throw new CatalogError("ctlg.err.exists", { name });
  await prisma.catalogBrand.update({ where: { id }, data: { name } });
}

export async function deleteBrand(id: string): Promise<void> {
  const ids = (await prisma.catalogModel.findMany({ where: { brandId: id }, select: { id: true } })).map((m) => m.id);
  await cleanupModels(ids);
  await prisma.catalogBrand.deleteMany({ where: { id } });
}

export type ModelInput = {
  code?: string;
  name: string;
  kind?: string;
  audience?: string;
  sizes?: string[];
  sizeChart?: CatalogStyle["sizeChart"];
  fabric?: string;
  fit?: string;
  features?: string;
  care?: string;
  notes?: string;
};

const short = (v: string | undefined, max: number) => (v ?? "").trim().slice(0, max);

function modelData(input: ModelInput) {
  const sizes = [...new Set((input.sizes ?? []).map((s) => s.trim()).filter(Boolean))].slice(0, SAFE_LIST_MAX);
  const chart = Object.fromEntries(Object.entries(input.sizeChart ?? {}).filter(([k]) => k.trim()).slice(0, SAFE_LIST_MAX));
  return {
    code: short(input.code, 40),
    name: nameOrThrow(input.name),
    kind: short(input.kind, 60),
    audience: short(input.audience, 60),
    sizes: JSON.stringify(sizes),
    sizeChart: JSON.stringify(chart),
    fabric: short(input.fabric, 500),
    fit: short(input.fit, 120),
    features: short(input.features, 2000),
    care: short(input.care, 500),
    notes: short(input.notes, 2000),
  };
}

export async function createModel(brandId: string, input: ModelInput): Promise<string> {
  if (!(await prisma.catalogBrand.findUnique({ where: { id: brandId } }))) throw new CatalogError("ctlg.err.notFound");
  const agg = await prisma.catalogModel.aggregate({ where: { brandId }, _max: { sortOrder: true } });
  return (await prisma.catalogModel.create({ data: { brandId, ...modelData(input), sortOrder: nextOrder(agg._max.sortOrder) } })).id;
}

export async function updateModel(id: string, input: ModelInput): Promise<void> {
  if (!(await prisma.catalogModel.findUnique({ where: { id } }))) throw new CatalogError("ctlg.err.notFound");
  await prisma.catalogModel.update({ where: { id }, data: modelData(input) });
}

export async function deleteModel(id: string): Promise<void> {
  await cleanupModels([id]);
  await prisma.catalogModel.deleteMany({ where: { id } });
}
