// Katalog islemleri (yalnizca YEREL veritabani; Etsy'ye hicbir cagri yok).
// Renkler TEK ortak listede (MockupColor; Katalog -> Renkler'de olusturulur). Modeller bu listeden renk secer (CatalogModelColor);
// model icinde yeni renk olusturulamaz.
import "server-only";
import { prisma } from "@/lib/db";
import { createProfile, getProfile, ProfileError, setProfileVariations } from "@/lib/repositories/profiles";
import { getCostDefaults } from "@/lib/settings";
import { buildModelsVariations, defaultStyleLabel, mergePrices, parseProfileModels, type BuildModel, type BuildReport, type VariationsInput } from "./multi-profile";
import { guessColorHex } from "@/lib/colors/guess";
import { CatalogError } from "./errors";
import { getCatalogStyle } from "./tree";
import { CATALOG_DEFAULT_PRICE, catalogDescriptionTemplate, catalogProfileName } from "./profile-builder";
import type { CatalogShade, CatalogStyle } from "./types";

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
export type ProfileModelEntry = { id: string; label: string };

async function loadBuildModels(entries: readonly ProfileModelEntry[]): Promise<BuildModel[]> {
  const out: BuildModel[] = [];
  for (const e of entries) {
    const style = await styleOrThrow(e.id);
    const colors = (await listStyleColors(e.id)).map((c) => ({ id: c.id, name: c.name, shade: c.shade }));
    out.push({ style, label: e.label?.trim() || defaultStyleLabel(style), colors });
  }
  return out;
}

async function generalCost(): Promise<number> {
  const c = await getCostDefaults();
  return Math.round((c.print + c.packaging + c.shipping + c.other) * 100) / 100;
}

/** Olusturma ekranindaki canli kontrol: bedenler, renkler, model basina eksikler, kapali kombinasyonlar, urun siniri. */
export async function previewProfileFromModels(entries: readonly ProfileModelEntry[]): Promise<BuildReport> {
  if (entries.length === 0) throw new CatalogError("brand.err.pickColors");
  return buildModelsVariations(await loadBuildModels(entries), await generalCost()).report;
}

/**
 * Yeni YEREL profil (pasif): 1 model -> Size x Color, 2+ model -> Style x Size x Color. Olmayan kombinasyonlar kapali,
 * maliyetler modelden + genel maliyetler. Ana model (ilk) kategoriyi ve {size_chart} {fabric} {brand} {care} kodlarini verir.
 * Etsy'ye hicbir sey gonderilmez.
 */
export async function createProfileFromModels(entries: readonly ProfileModelEntry[], rawName?: string): Promise<ProfileFromStyleResult> {
  if (entries.length === 0) throw new CatalogError("brand.err.pickColors");
  const models = await loadBuildModels(entries);
  const { input, report } = buildModelsVariations(models, await generalCost());
  if (report.errors.includes("noColors")) throw new CatalogError("brand.err.pickColors");
  if (report.errors.length) throw new CatalogError(`ctlg.multi.err.${report.errors[0]}`);
  const main = models[0].style;
  const taken = new Set((await prisma.listingProfile.findMany({ select: { name: true } })).map((p) => p.name.toLowerCase()));
  const auto = models.length > 1 ? models.map((m) => [m.style.brand, m.style.style || m.style.name].join(" ")).join(" + ") : catalogProfileName(main);
  const base = (rawName?.trim() || auto).slice(0, 72);
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} (${i})`;
  let created;
  try {
    created = await createProfile({
      name,
      isActive: false,
      description: catalogDescriptionTemplate(models.length > 1),
      price: CATALOG_DEFAULT_PRICE,
      variations: input,
      catalogStyle: main.key,
      taxonomyId: main.taxonomyId ?? null,
    });
  } catch (err) {
    if (err instanceof ProfileError) throw new CatalogError("brand.err.profileFailed");
    throw err;
  }
  const stored = models.map((m, i) => ({ id: m.style.key, label: models.length > 1 ? m.label : (entries[i].label ?? "") }));
  await prisma.listingProfile.update({ where: { id: created.id }, data: { catalogModels: JSON.stringify(stored) } });
  return { id: created.id, name: created.name };
}

/** Tek modelden profil (model sayfasi). */
export async function createProfileFromStyle(styleKey: string): Promise<ProfileFromStyleResult> {
  const style = await styleOrThrow(styleKey);
  const colors = await listStyleColors(styleKey);
  if (colors.length === 0) throw new CatalogError("brand.err.pickColors");
  const built = buildModelsVariations([{ style, label: "", colors: colors.map((c) => ({ id: c.id, name: c.name, shade: c.shade })) }], 0);
  if (built.report.products > built.report.cap) throw new CatalogError("brand.err.tooMany", { max: Math.floor(built.report.cap / Math.max(1, style.sizes.length)), count: colors.length });
  return createProfileFromModels([{ id: styleKey, label: "" }]);
}

/** Profilin modelleri: catalogModels, yoksa catalogStyle (tek model). */
export async function profileModelEntries(profileId: string): Promise<ProfileModelEntry[]> {
  const p = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { catalogStyle: true, catalogModels: true } });
  if (!p) return [];
  const list = parseProfileModels(p.catalogModels);
  if (list.length) return list;
  return p.catalogStyle ? [{ id: p.catalogStyle, label: "" }] : [];
}

export type SyncPreview = { report: BuildReport; changes: string[] };

function describeChanges(prev: VariationsInput, next: VariationsInput): string[] {
  const out: string[] = [];
  const vals = (m: VariationsInput, name: string) => m.variations.find((v) => v.name === name)?.values.map((x) => x.value) ?? [];
  for (const n of ["Style", "Size", "Color"]) {
    const a = vals(prev, n);
    const b = vals(next, n);
    const add = b.filter((x) => !a.includes(x));
    const rem = a.filter((x) => !b.includes(x));
    if (add.length) out.push(`+${n}: ${add.join(", ")}`);
    if (rem.length) out.push(`-${n}: ${rem.join(", ")}`);
  }
  const off = (m: VariationsInput) => new Set(m.combos.filter((c) => c.enabled === false).map((c) => c.keys.join("|")));
  const a = off(prev);
  const b = off(next);
  const closed = [...b].filter((k) => !a.has(k)).length;
  const opened = [...a].filter((k) => !b.has(k)).length;
  if (closed) out.push(`closed:${closed}`);
  if (opened) out.push(`opened:${opened}`);
  const costs = (m: VariationsInput) =>
    JSON.stringify([m.variations.map((v) => v.values.map((x) => x.cost ?? null)), m.combos.filter((c) => c.enabled !== false && c.cost != null).map((c) => [c.keys.join("|"), c.cost])]);
  if (costs(prev) !== costs(next)) out.push("costs");
  return out;
}

async function buildSync(profileId: string): Promise<{ next: VariationsInput; report: BuildReport; prevInput: VariationsInput }> {
  const entries = await profileModelEntries(profileId);
  if (entries.length === 0) throw new CatalogError("ctlg.multi.err.noModels");
  const models = await loadBuildModels(entries);
  const built = buildModelsVariations(models, await generalCost());
  const dto = await getProfile(profileId);
  if (!dto) throw new CatalogError("ctlg.err.notFound");
  const vm = dto.variationModel;
  const prevInput: VariationsInput = {
    variations: vm.variations.map((v) => ({
      name: v.name,
      isColor: v.isColor,
      values: v.values.map((x) => ({ value: x.value, shade: x.shade, cost: x.costCents == null ? null : x.costCents / 100, price: x.priceCents == null ? null : x.priceCents / 100 })),
    })),
    priceMode: vm.priceMode,
    combos: vm.combos.map((c) => ({ keys: c.keys, cost: c.costCents == null ? null : c.costCents / 100, price: c.priceCents == null ? null : c.priceCents / 100, ...(c.enabled === false ? { enabled: false } : {}) })),
  };
  const next = mergePrices(built.input, { variations: vm.variations, priceMode: vm.priceMode, combos: vm.combos });
  return { next, report: built.report, prevInput };
}

/** "Modellerden guncelle" onizlemesi: ne degisecek (fiyatlar korunur). */
export async function previewProfileSync(profileId: string): Promise<SyncPreview> {
  const { next, report, prevInput } = await buildSync(profileId);
  return { report, changes: describeChanges(prevInput, next) };
}

/** Uygular: varyasyonlar modellerden yeniden kurulur, fiyatlar korunur. Yalnizca yerel profil; Etsy'ye gonderim ayri. */
export async function applyProfileSync(profileId: string): Promise<SyncPreview> {
  const { next, report, prevInput } = await buildSync(profileId);
  if (report.errors.length) throw new CatalogError(`ctlg.multi.err.${report.errors[0]}`);
  try {
    await setProfileVariations(profileId, next);
  } catch (err) {
    if (err instanceof ProfileError) throw new CatalogError("brand.err.profileFailed");
    throw err;
  }
  return { report, changes: describeChanges(prevInput, next) };
}
