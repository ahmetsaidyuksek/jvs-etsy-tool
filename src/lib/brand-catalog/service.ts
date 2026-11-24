// Marka katalogu islemleri (yalnizca YEREL veritabani; Etsy'ye hicbir cagri yok).
import "server-only";
import { prisma } from "@/lib/db";
import { createProfile, ProfileError } from "@/lib/repositories/profiles";
import { addCatalogColors } from "@/lib/mockup-library/service";
import { colorKey } from "@/lib/mockup-library/types";
import { stockKey } from "@/lib/stock/resolve";
import { brandLabel, etsyColorName, findStyle, normalizeColorName } from "./catalog";
import { buildCatalogProfileInput, catalogProfileName } from "./profile-builder";
import type { CatalogColor, CatalogStyle } from "./types";

/** `key` bir i18n anahtaridir (brand.err.*); eylem katmani ceviri yapar. */
export class CatalogError extends Error {
  constructor(
    readonly key: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "CatalogError";
  }
}

function styleOrThrow(key: string): CatalogStyle {
  const s = findStyle(key);
  if (!s) throw new CatalogError("brand.err.unknownStyle");
  return s;
}

/**
 * Secilen renk adlarini (ad duyarsiz) modelin renklerine cevirir; modelde olmayanlar atilir, tekrarlar elenir, model sirasi korunur.
 * Donen adlar Etsy'ye uygundur (20 karakter sinirini asan adlar kisaltilir); kutuphane, stok ve profil ayni adi kullanir.
 */
export function pickStyleColors(style: CatalogStyle, names: readonly string[]): CatalogColor[] {
  const want = new Set(names.map(normalizeColorName));
  return style.colors.filter((c) => want.has(normalizeColorName(c.name))).map((c) => ({ ...c, name: etsyColorName(c.name) }));
}

export async function listLibraryColors(): Promise<{ name: string; shade: "light" | "dark" }[]> {
  const rows = await prisma.mockupColor.findMany({ orderBy: [{ rank: "asc" }, { name: "asc" }], select: { name: true, shade: true } });
  return rows.map((r) => ({ name: r.name, shade: r.shade === "dark" ? "dark" : "light" }));
}

/** Secilen renkleri bos mockup kutuphanesine katalog tonuyla ekler; var olan adlar atlanir. */
export async function addStyleColorsToLibrary(styleKey: string, names: readonly string[]): Promise<{ added: string[]; skipped: string[] }> {
  const style = styleOrThrow(styleKey);
  const colors = pickStyleColors(style, names);
  if (colors.length === 0) throw new CatalogError("brand.err.pickColors");
  return addCatalogColors(colors.map((c) => ({ name: c.name, shade: c.shade })));
}

export type StockAddResult = { productName: string; productCreated: boolean; added: number; skipped: number };

/** Boş ürünü (yoksa) olusturur ve secilen renkler x modelin bedenleri icin 0 adetli stok satirlari ekler; var olanlar atlanir. */
export async function addStyleToStock(styleKey: string, names: readonly string[]): Promise<StockAddResult> {
  const style = styleOrThrow(styleKey);
  const colors = pickStyleColors(style, names);
  if (colors.length === 0) throw new CatalogError("brand.err.pickColors");
  const name = brandLabel(style);
  let product = await prisma.blankProduct.findUnique({ where: { name } });
  const productCreated = !product;
  if (!product) product = await prisma.blankProduct.create({ data: { name, garmentType: style.garmentType, supplierCode: style.style } });
  const existing = await prisma.blankStock.findMany({ where: { productId: product.id }, select: { color: true, size: true } });
  const have = new Set(existing.map((s) => stockKey(product.id, s.color, s.size)));
  const rows: { productId: string; color: string; size: string; quantity: number; threshold: number }[] = [];
  for (const c of colors) {
    for (const size of style.sizes) {
      if (have.has(stockKey(product.id, c.name, size))) continue;
      rows.push({ productId: product.id, color: c.name, size, quantity: 0, threshold: 0 });
    }
  }
  if (rows.length > 0) await prisma.blankStock.createMany({ data: rows });
  return { productName: name, productCreated, added: rows.length, skipped: colors.length * style.sizes.length - rows.length };
}

export type ProfileFromStyleResult = { id: string; name: string; linkedStock: boolean };

/**
 * Yeni YEREL profil: Size = modelin bedenleri, Color = secilen renkler (kutuphanedeki ton varsa o, yoksa katalog tonu), pasif,
 * aciklama sablonu yeni kodlarla. Boş ürün (ad: marka + model) varsa stok kurali baglanir. Etsy'ye hicbir sey gonderilmez.
 */
export async function createProfileFromStyle(styleKey: string, names: readonly string[]): Promise<ProfileFromStyleResult> {
  const style = styleOrThrow(styleKey);
  const colors = pickStyleColors(style, names);
  const lib = await listLibraryColors();
  const shades = new Map<string, "light" | "dark">();
  for (const l of lib) {
    const hit = colors.find((c) => colorKey(c.name) === colorKey(l.name));
    if (hit) shades.set(hit.name, l.shade);
  }
  const built = buildCatalogProfileInput(style, { colors, shades });
  if (!built.ok) throw new CatalogError(built.error === "noColors" ? "brand.err.pickColors" : "brand.err.tooMany", { max: built.max, count: built.count });

  const taken = new Set((await prisma.listingProfile.findMany({ select: { name: true } })).map((p) => p.name.toLowerCase()));
  const base = catalogProfileName(style);
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} (${i})`;

  let created;
  try {
    created = await createProfile({ ...built.input, name });
  } catch (err) {
    if (err instanceof ProfileError) throw new CatalogError("brand.err.profileFailed");
    throw err;
  }
  const product = await prisma.blankProduct.findUnique({ where: { name: brandLabel(style) }, select: { id: true } });
  if (product) await prisma.profileStockRule.create({ data: { profileId: created.id, sizePrefix: "", productId: product.id } });
  return { id: created.id, name: created.name, linkedStock: product !== null };
}
