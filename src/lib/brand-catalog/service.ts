// Katalog islemleri (yalnizca YEREL veritabani; Etsy'ye hicbir cagri yok). Model renkleri CatalogColor tablosunda.
import "server-only";
import { prisma } from "@/lib/db";
import { createProfile, ProfileError } from "@/lib/repositories/profiles";
import { addCatalogColors } from "@/lib/mockup-library/service";
import { colorKey } from "@/lib/mockup-library/types";
import { HEX_RE, guessColorHex, shadeForHex } from "@/lib/colors/guess";
import { etsyColorName, findStyle, normalizeColorName } from "./catalog";
import { buildCatalogProfileInput, catalogProfileName } from "./profile-builder";
import type { CatalogColor, CatalogShade, CatalogStyle } from "./types";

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

export const MAX_STYLE_COLORS = 120;
export const MAX_COLOR_NAME = 40;

function styleOrThrow(key: string): CatalogStyle {
  const s = findStyle(key);
  if (!s) throw new CatalogError("brand.err.unknownStyle");
  return s;
}

const cleanName = (raw: string): string => raw.trim().replace(/\s+/g, " ");
const cleanHex = (v: string | null | undefined): string | null => (v && HEX_RE.test(v.trim()) ? v.trim().toUpperCase() : null);
const asShade = (v: unknown): CatalogShade => (v === "dark" ? "dark" : "light");

export type StyleColorDTO = { id: string; name: string; hex: string | null; shade: CatalogShade; rank: number };

export async function listStyleColors(styleKey: string): Promise<StyleColorDTO[]> {
  const rows = await prisma.catalogColor.findMany({ where: { styleKey }, orderBy: [{ rank: "asc" }, { name: "asc" }] });
  return rows.map((r) => ({ id: r.id, name: r.name, hex: r.hex ?? guessColorHex(r.name), shade: asShade(r.shade), rank: r.rank }));
}

/** Model basina renk sayisi (katalog kartlari icin). */
export async function colorCountsByStyle(): Promise<Record<string, number>> {
  const rows = await prisma.catalogColor.groupBy({ by: ["styleKey"], _count: { _all: true } });
  return Object.fromEntries(rows.map((r) => [r.styleKey, r._count._all]));
}

/**
 * Modele renk(ler) ekler. Birden cok ad virgul/satir ile verilebilir. Renk kodu verilmezse addan tahmin edilir,
 * ton verilmezse renk kodunun parlakligindan onerilir. Var olan adlar atlanir.
 */
export async function addStyleColors(styleKey: string, items: readonly { name: string; hex?: string | null; shade?: CatalogShade | null }[]): Promise<{ added: number; skipped: number }> {
  styleOrThrow(styleKey);
  const existing = await prisma.catalogColor.findMany({ where: { styleKey }, select: { name: true, rank: true } });
  const taken = new Set(existing.map((c) => normalizeColorName(c.name)));
  let rank = Math.max(0, ...existing.map((c) => c.rank));
  let added = 0;
  let skipped = 0;
  for (const it of items) {
    const name = cleanName(it.name);
    if (!name || [...name].length > MAX_COLOR_NAME || taken.has(normalizeColorName(name)) || existing.length + added >= MAX_STYLE_COLORS) {
      if (name) skipped++;
      continue;
    }
    const hex = cleanHex(it.hex) ?? guessColorHex(name);
    const shade = it.shade ?? (hex ? shadeForHex(hex) : "light");
    await prisma.catalogColor.create({ data: { styleKey, name, hex, shade, rank: ++rank } });
    taken.add(normalizeColorName(name));
    added++;
  }
  return { added, skipped };
}

export async function updateStyleColor(id: string, patch: { name?: string; hex?: string | null; shade?: CatalogShade }): Promise<void> {
  const row = await prisma.catalogColor.findUnique({ where: { id } });
  if (!row) throw new CatalogError("brand.err.colorNotFound");
  const data: { name?: string; hex?: string | null; shade?: CatalogShade } = {};
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (!name || [...name].length > MAX_COLOR_NAME) throw new CatalogError("brand.err.colorName", { max: MAX_COLOR_NAME });
    if (normalizeColorName(name) !== normalizeColorName(row.name)) {
      const clash = await prisma.catalogColor.findMany({ where: { styleKey: row.styleKey, id: { not: id } }, select: { name: true } });
      if (clash.some((c) => normalizeColorName(c.name) === normalizeColorName(name))) throw new CatalogError("brand.err.colorExists", { name });
    }
    data.name = name;
  }
  if (patch.hex !== undefined) data.hex = patch.hex === null ? guessColorHex(data.name ?? row.name) : cleanHex(patch.hex);
  if (patch.shade) data.shade = patch.shade;
  await prisma.catalogColor.update({ where: { id }, data });
}

export async function deleteStyleColors(styleKey: string, ids: readonly string[]): Promise<number> {
  return (await prisma.catalogColor.deleteMany({ where: { styleKey, id: { in: [...ids] } } })).count;
}

/** Baska bir modelin renklerini kopyalar (var olan adlar atlanir). */
export async function copyStyleColors(fromKey: string, toKey: string): Promise<{ added: number; skipped: number }> {
  styleOrThrow(fromKey);
  const src = await listStyleColors(fromKey);
  return addStyleColors(toKey, src.map((c) => ({ name: c.name, hex: c.hex, shade: c.shade })));
}

/** Secilen renk adlarini (ad duyarsiz) modelin renklerine cevirir; Etsy'ye uygun adla (20 karakter). */
export async function pickStyleColors(styleKey: string, names: readonly string[]): Promise<CatalogColor[]> {
  const want = new Set(names.map(normalizeColorName));
  return (await listStyleColors(styleKey)).filter((c) => want.has(normalizeColorName(c.name))).map((c) => ({ name: etsyColorName(c.name), hex: c.hex, shade: c.shade }));
}

export async function listLibraryColors(): Promise<{ name: string; shade: "light" | "dark" }[]> {
  const rows = await prisma.mockupColor.findMany({ orderBy: [{ rank: "asc" }, { name: "asc" }], select: { name: true, shade: true } });
  return rows.map((r) => ({ name: r.name, shade: r.shade === "dark" ? "dark" : "light" }));
}

/** Secilen renkleri mockup sablonu kutuphanesine model tonuyla ekler; var olan adlar atlanir. */
export async function addStyleColorsToLibrary(styleKey: string, names: readonly string[]): Promise<{ added: string[]; skipped: string[] }> {
  styleOrThrow(styleKey);
  const colors = await pickStyleColors(styleKey, names);
  if (colors.length === 0) throw new CatalogError("brand.err.pickColors");
  return addCatalogColors(colors.map((c) => ({ name: c.name, shade: c.shade })));
}

export type ProfileFromStyleResult = { id: string; name: string };

/**
 * Yeni YEREL profil: Size = modelin bedenleri, Color = secilen renkler (kutuphanedeki ton varsa o, yoksa model tonu), pasif,
 * aciklama sablonu yeni kodlarla. Etsy'ye hicbir sey gonderilmez.
 */
export async function createProfileFromStyle(styleKey: string, names: readonly string[]): Promise<ProfileFromStyleResult> {
  const style = styleOrThrow(styleKey);
  const colors = await pickStyleColors(styleKey, names);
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
  return { id: created.id, name: created.name };
}
