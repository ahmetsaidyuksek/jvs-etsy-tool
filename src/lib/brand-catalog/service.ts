// Katalog islemleri (yalnizca YEREL veritabani; Etsy'ye hicbir cagri yok).
// Renkler TEK ortak listede (MockupColor; Katalog -> Renkler'de olusturulur). Modeller bu listeden renk secer (CatalogModelColor);
// model icinde yeni renk olusturulamaz.
import "server-only";
import { prisma } from "@/lib/db";
import { createProfile, ProfileError } from "@/lib/repositories/profiles";
import { guessColorHex } from "@/lib/colors/guess";
import { etsyColorName } from "./catalog";
import { CatalogError } from "./errors";
import { getCatalogStyle } from "./tree";
import { buildCatalogProfileInput, catalogProfileName } from "./profile-builder";
import type { CatalogColor, CatalogShade, CatalogStyle } from "./types";

export { CatalogError };

export const MAX_STYLE_COLORS = 120;

async function styleOrThrow(key: string): Promise<CatalogStyle> {
  const s = await getCatalogStyle(key);
  if (!s) throw new CatalogError("brand.err.unknownStyle");
  return s;
}

const asShade = (v: unknown): CatalogShade => (v === "dark" ? "dark" : "light");

/** Ortak listedeki bir renk. `id` = ana liste (MockupColor) kimligi; `mockups` = o renkteki bos mockup sayisi. */
export type SharedColorDTO = { id: string; name: string; hex: string | null; shade: CatalogShade; rank: number; mockups: number };
/** Modelin rengi (ana listeden). */
export type StyleColorDTO = SharedColorDTO;

/** Ana renk listesi (sirali). */
export async function listSharedColors(): Promise<SharedColorDTO[]> {
  const rows = await prisma.mockupColor.findMany({ orderBy: [{ rank: "asc" }, { name: "asc" }], include: { _count: { select: { mockups: true } } } });
  return rows.map((r) => ({ id: r.id, name: r.name, hex: r.hex ?? guessColorHex(r.name), shade: asShade(r.shade), rank: r.rank, mockups: r._count.mockups }));
}

/** Modelin renkleri, ana listedeki sirayla. */
export async function listStyleColors(styleKey: string): Promise<StyleColorDTO[]> {
  const links = await prisma.catalogModelColor.findMany({ where: { modelId: styleKey }, include: { color: { include: { _count: { select: { mockups: true } } } } } });
  return links
    .map((l) => ({ id: l.color.id, name: l.color.name, hex: l.color.hex ?? guessColorHex(l.color.name), shade: asShade(l.color.shade), rank: l.color.rank, mockups: l.color._count.mockups }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "tr"));
}

/** Model basina renk sayisi (katalog kartlari icin). */
export async function colorCountsByStyle(): Promise<Record<string, number>> {
  const rows = await prisma.catalogModelColor.groupBy({ by: ["modelId"], _count: { _all: true } });
  return Object.fromEntries(rows.map((r) => [r.modelId, r._count._all]));
}

/** Ana listeden modele renk ekler (zaten olanlar ve listede olmayan kimlikler atlanir). */
export async function addStyleColors(styleKey: string, colorIds: readonly string[]): Promise<{ added: number; skipped: number }> {
  await styleOrThrow(styleKey);
  const [existing, valid] = await Promise.all([
    prisma.catalogModelColor.findMany({ where: { modelId: styleKey }, select: { colorId: true } }),
    prisma.mockupColor.findMany({ where: { id: { in: [...colorIds] } }, select: { id: true } }),
  ]);
  const have = new Set(existing.map((e) => e.colorId));
  const ok = new Set(valid.map((v) => v.id));
  const todo = [...new Set(colorIds)].filter((id) => ok.has(id) && !have.has(id));
  const room = Math.max(0, MAX_STYLE_COLORS - have.size);
  const add = todo.slice(0, room);
  if (todo.length > room) throw new CatalogError("ctlg.colors.tooMany", { max: MAX_STYLE_COLORS });
  if (add.length) await prisma.catalogModelColor.createMany({ data: add.map((colorId) => ({ modelId: styleKey, colorId })) });
  return { added: add.length, skipped: colorIds.length - add.length };
}

/** Modelden renk(ler)i cikarir (ana listedeki renk silinmez). */
export async function removeStyleColors(styleKey: string, colorIds: readonly string[]): Promise<number> {
  return (await prisma.catalogModelColor.deleteMany({ where: { modelId: styleKey, colorId: { in: [...colorIds] } } })).count;
}

/** Baska bir modelin renklerini bu modele de ekler (var olanlar atlanir). */
export async function copyStyleColors(fromKey: string, toKey: string): Promise<{ added: number; skipped: number }> {
  await styleOrThrow(fromKey);
  const src = await prisma.catalogModelColor.findMany({ where: { modelId: fromKey }, select: { colorId: true } });
  return addStyleColors(toKey, src.map((s) => s.colorId));
}

export type ProfileFromStyleResult = { id: string; name: string };

/**
 * Yeni YEREL profil: Size = modelin bedenleri, Color = modelin renkleri (ana listedeki tonlariyla), pasif,
 * aciklama sablonu yeni kodlarla. Etsy'ye hicbir sey gonderilmez.
 */
export async function createProfileFromStyle(styleKey: string): Promise<ProfileFromStyleResult> {
  const style = await styleOrThrow(styleKey);
  const colors: CatalogColor[] = (await listStyleColors(styleKey)).map((c) => ({ name: etsyColorName(c.name), hex: c.hex, shade: c.shade }));
  const built = buildCatalogProfileInput(style, { colors });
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
