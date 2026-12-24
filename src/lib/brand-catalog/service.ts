import { getBusinessScope } from "@/lib/business-scope";
// Katalog islemleri (yalnizca YEREL veritabani; Etsy'ye hicbir cagri yok).
// Renkler TEK ortak listede (MockupColor; Katalog -> Renkler'de olusturulur). Modeller bu listeden renk secer (CatalogModelColor);
// model icinde yeni renk olusturulamaz.
import "server-only";
import { prisma } from "@/lib/db";
import { createProfile, getProfile, ProfileError, setProfileVariations } from "@/lib/repositories/profiles";
import { getCostDefaults } from "@/lib/settings";
import { linkMockupsToProfile } from "@/lib/mockup-library/service";
import { hasPrintBox, modelMockupStatus, type MockupColorRow, type MockupLite, type ModelMockupStatus } from "./mockup-match";
import { buildModelsVariations, defaultStyleLabel, mergePrices, parseIdList, parseProfileModels, profileModelIds, type BuildModel, type BuildOptions, type BuildReport, type VariationsInput } from "./multi-profile";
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

export type ProfileFromStyleResult = { id: string; name: string; linkedMockups?: number };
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
export type ComposePreview = BuildReport & { mockups: { label: string; matched: number; missingColors: string[]; noBox: number; rows: MockupColorRow[] }[] };

export async function previewProfileFromModels(entries: readonly ProfileModelEntry[], opts: BuildOptions = {}): Promise<ComposePreview> {
  if (entries.length === 0) throw new CatalogError("brand.err.pickColors");
  const models = await loadBuildModels(entries);
  const report = buildModelsVariations(models, await generalCost(), opts).report;
  const st = await modelsMockupStatus(models.map((m) => ({ id: m.style.key, label: m.label })));
  return { ...report, mockups: models.map((m) => ({ label: m.label || m.style.name, matched: st[m.style.key]?.matched.length ?? 0, missingColors: st[m.style.key]?.missingColors ?? [], noBox: st[m.style.key]?.noBox.length ?? 0, rows: st[m.style.key]?.rows ?? [] })) };
}

/** Profil sayfasi: bu profile gelen model gorselleri ve profilde kapatilanlar. */
export async function profileModelMedia(profileId: string): Promise<{ id: string; title: string; fileName: string; model: string; on: boolean }[]> {
  const p = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { catalogStyle: true, catalogModels: true, modelMediaOff: true } });
  if (!p) return [];
  const { grants } = await getBusinessScope();
  const ids = profileModelIds(p).filter(id => !grants?.CatalogModel || grants.CatalogModel.includes(id));
  const off = new Set(parseIdList(p.modelMediaOff));
  const rows = await prisma.modelMedia.findMany({ where: { modelId: { in: ids }, include: true, status: "uploaded" }, include: { model: { select: { code: true, name: true } } }, orderBy: [{ rank: "asc" }, { createdAt: "asc" }] });
  const order = new Map(ids.map((id, i) => [id, i]));
  return rows
    .sort((a, b) => (order.get(a.modelId) ?? 0) - (order.get(b.modelId) ?? 0))
    .map((r) => ({ id: r.id, title: r.title, fileName: r.fileName, model: r.model.code || r.model.name, on: !off.has(r.id) }));
}

/** Model gorselini bu profilde ilana ekle / ekleme. */
export async function setProfileModelMedia(profileId: string, mediaId: string, on: boolean): Promise<void> {
  const p = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { modelMediaOff: true } });
  if (!p) throw new CatalogError("ctlg.err.notFound");
  const off = new Set(parseIdList(p.modelMediaOff));
  if (on) off.delete(mediaId);
  else off.add(mediaId);
  await prisma.listingProfile.update({ where: { id: profileId }, data: { modelMediaOff: JSON.stringify([...off]) } });
}

/**
 * Yeni YEREL profil (pasif): 1 model -> Size x Color, 2+ model -> Style x Size x Color. Olmayan kombinasyonlar kapali,
 * maliyetler modelden + genel maliyetler. Ana model (ilk) kategoriyi ve {size_chart} {fabric} {brand} {care} kodlarini verir.
 * Etsy'ye hicbir sey gonderilmez.
 */
export async function createProfileFromModels(entries: readonly ProfileModelEntry[], rawName?: string, opts: BuildOptions = {}): Promise<ProfileFromStyleResult> {
  if (entries.length === 0) throw new CatalogError("brand.err.pickColors");
  const models = await loadBuildModels(entries);
  const { input, report, baseCost } = buildModelsVariations(models, await generalCost(), opts);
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
      description: main.productSpec ? "{title}\n\n{models}\n\n{fabric}\n\n{care}" : catalogDescriptionTemplate(models.length > 1),
      ...(baseCost!==undefined?{baseCost}:{}),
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
  await prisma.listingProfile.update({ where: { id: created.id }, data: { catalogModels: JSON.stringify(stored), catalogMaxSize: report.maxSize ?? "" } });
  const linkedMockups = await autoLinkProfileMockups(created.id);
  return { id: created.id, name: created.name, linkedMockups };
}

/** Tek modelden profil (model sayfasi). */
export async function createProfileFromStyle(styleKey: string): Promise<ProfileFromStyleResult> {
  const style=await styleOrThrow(styleKey);
  const colors = await listStyleColors(styleKey);
  if (!style.productSpec && colors.length === 0) throw new CatalogError("brand.err.pickColors");
  return createProfileFromModels([{ id: styleKey, label: "" }]);
}

/** Profilin modelleri: catalogModels, yoksa catalogStyle (tek model). */
export async function profileModelEntries(profileId: string): Promise<ProfileModelEntry[]> {
  const p = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { catalogStyle: true, catalogModels: true } });
  if (!p) return [];
  const list = parseProfileModels(p.catalogModels);
  const { grants } = await getBusinessScope();
  const entries = list.length ? list : p.catalogStyle ? [{ id: p.catalogStyle, label: "" }] : [];
  return entries.filter(item => !grants?.CatalogModel || grants.CatalogModel.includes(item.id));
}

export type SyncPreview = { report: BuildReport; changes: string[]; linkedMockups?: number };

function describeChanges(prev: VariationsInput, next: VariationsInput): string[] {
  const out: string[] = [];
  const vals = (m: VariationsInput, name: string) => m.variations.find((v) => v.name === name)?.values.map((x) => x.value) ?? [];
  for (const n of new Set([...prev.variations.map(v=>v.name),...next.variations.map(v=>v.name)])) {
    const a = vals(prev, n);
    const b = vals(next, n);
    const add = b.filter((x) => !a.includes(x));
    const rem = a.filter((x) => !b.includes(x));
    if (add.length) out.push(`+${n}: ${add.join(", ")}`);
    if (rem.length) out.push(`-${n}: ${rem.join(", ")}`);
  }
  const off = (m: VariationsInput) => new Set(m.combos.filter((c) => c.enabled === false).map((c) => JSON.stringify(c.keys)));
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

async function buildSync(profileId: string): Promise<{ next: VariationsInput; report: BuildReport; prevInput: VariationsInput; baseCost?:number|null; baseCostChanged:boolean }> {
  const entries = await profileModelEntries(profileId);
  if (entries.length === 0) throw new CatalogError("ctlg.multi.err.noModels");
  const models = await loadBuildModels(entries);
  const saved = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { catalogMaxSize: true } });
  const dto = await getProfile(profileId);
  if (!dto) throw new CatalogError("ctlg.err.notFound");
  // Duzen profilden: "Style" varyasyonu varsa ayri (Style x Size), yoksa birlesik ("T-shirt / S")
  const layout = dto.variationModel.variations.some((v) => /^style$/i.test(v.name.trim())) ? "split" : "combined";
  const built = buildModelsVariations(models, await generalCost(), { maxSize: saved?.catalogMaxSize || null, layout });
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
  const sameNames=JSON.stringify(built.input.variations.map(v=>v.name.toLowerCase()))===JSON.stringify(vm.variations.map(v=>v.name.toLowerCase()));
  const keepCombos=!built.report.flexibleAxes||sameNames;
  const next = mergePrices(built.input, { variations: vm.variations, priceMode: keepCombos?vm.priceMode:built.input.priceMode, combos: keepCombos?vm.combos:[] });
  const baseCostChanged=built.baseCost!==undefined && (built.baseCost===null?null:Math.round(built.baseCost*100))!==dto.baseCostCents;
  return { next, report: built.report, prevInput, baseCost:built.baseCost,baseCostChanged };
}

/** "Modellerden guncelle" onizlemesi: ne degisecek (fiyatlar korunur). */
export async function previewProfileSync(profileId: string): Promise<SyncPreview> {
  const { next, report, prevInput,baseCostChanged } = await buildSync(profileId);
  const changes=describeChanges(prevInput,next);if(baseCostChanged&&!changes.includes("costs"))changes.push("costs");
  return { report, changes };
}

/** Uygular: varyasyonlar modellerden yeniden kurulur, fiyatlar korunur. Yalnizca yerel profil; Etsy'ye gonderim ayri. */
export async function applyProfileSync(profileId: string): Promise<SyncPreview> {
  const { next, report, prevInput,baseCost,baseCostChanged } = await buildSync(profileId);
  if (report.errors.length) throw new CatalogError(`ctlg.multi.err.${report.errors[0]}`);
  try {
    await setProfileVariations(profileId, next,baseCost);
  } catch (err) {
    if (err instanceof ProfileError) throw new CatalogError("brand.err.profileFailed");
    throw err;
  }
  const linkedMockups = await autoLinkProfileMockups(profileId);
  const changes=describeChanges(prevInput,next);if(baseCostChanged&&!changes.includes("costs"))changes.push("costs");
  return { report, changes, linkedMockups };
}

// --- Bos mockup'lar: model durumu (baski kutusu uyarisi) ve profile otomatik baglama ------------------------------

async function libraryLite(): Promise<MockupLite[]> {
  const rows = await prisma.libraryMockup.findMany({ where: { status: "uploaded" }, select: { id: true, colorId: true, garmentType: true, modelIds: true, fileName: true, printAreas: true, color: { select: { name: true } } } });
  return rows.map((r) => ({ id: r.id, colorId: r.colorId, colorName: r.color.name, garmentType: r.garmentType, modelIds: parseIdList(r.modelIds), fileName: r.fileName, hasBox: hasPrintBox(r.printAreas) }));
}

/** Modellerin bos mockup durumu: uygun mockup, mockup'i olmayan renkler, baski kutusu cizilmemis mockup'lar. */
export async function modelsMockupStatus(entries: readonly { id: string; label?: string }[]): Promise<Record<string, ModelMockupStatus>> {
  const lib = await libraryLite();
  const out: Record<string, ModelMockupStatus> = {};
  for (const e of entries) {
    const s = await getCatalogStyle(e.id);
    if (!s) continue;
    const colors = (s.colorIds ?? []).map((id) => ({ id, name: s.colorNames?.[id] ?? id }));
    out[e.id] = modelMockupStatus({ id: e.id, kind: s.kind, name: s.name, label: e.label, colors }, lib);
  }
  return out;
}

/**
 * Profilin modellerine uyan bos mockup'lari profile baglar (renk + tisort turu; var olanlar atlanir).
 * Profil olusturulunca ve "Modellerden guncelle"de calisir. Doner: yeni baglanan sayisi.
 */
export async function autoLinkProfileMockups(profileId: string): Promise<number> {
  const entries = await profileModelEntries(profileId);
  if (entries.length === 0) return 0;
  const status = await modelsMockupStatus(entries);
  const ids = [...new Set(entries.flatMap((e) => status[e.id]?.matched ?? []))];
  return ids.length ? linkMockupsToProfile(profileId, ids) : 0;
}
