// Marka katalogu islemleri (yalnizca YEREL veritabani; Etsy'ye hicbir cagri yok).
import "server-only";
import { prisma } from "@/lib/db";
import { createProfile, ProfileError } from "@/lib/repositories/profiles";
import { addCatalogColors } from "@/lib/mockup-library/service";
import { colorKey } from "@/lib/mockup-library/types";
import { etsyColorName, findStyle, normalizeColorName } from "./catalog";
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
 * Donen adlar Etsy'ye uygundur (20 karakter sinirini asan adlar kisaltilir); kutuphane ve profil ayni adi kullanir.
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

export type ProfileFromStyleResult = { id: string; name: string };

/**
 * Yeni YEREL profil: Size = modelin bedenleri, Color = secilen renkler (kutuphanedeki ton varsa o, yoksa katalog tonu), pasif,
 * aciklama sablonu yeni kodlarla. Etsy'ye hicbir sey gonderilmez.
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
  return { id: created.id, name: created.name };
}
