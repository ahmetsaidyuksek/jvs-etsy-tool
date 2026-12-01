"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import {
  CatalogError,
  addStyleColors,
  applyProfileSync,
  createProfileFromModels,
  previewProfileFromModels,
  previewProfileSync,
  removeStyleColors,
  type ProfileFromStyleResult,
  setProfileModelMedia,
  type ComposePreview,
  type ProfileModelEntry,
  type SyncPreview,
} from "@/lib/brand-catalog/service";

import { createBrand, createCategory, createModel, deleteBrand, deleteCategory, deleteModel, renameBrand, renameCategory, setCategoryTaxonomy, setModelCosts, setModelTaxonomy, setModelUnavailable, updateModel, type ModelInput } from "@/lib/brand-catalog/tree";
import { getT } from "@/lib/i18n/server";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { ensureCategoryTree, renameCategoryFolder } from "@/lib/drive/feature-folders";
import type { TranslationKey } from "@/lib/i18n/types";
import { loadTaxonomyOptions } from "@/lib/etsy/load-options";
import type { TaxonomyOption } from "@/lib/etsy/options";

export type CatalogResult<T> = { ok: true; data: T } | { ok: false; error: string };

const styleKey = z.string().min(1).max(60);

async function fail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err instanceof CatalogError) return { ok: false, error: t(err.key as TranslationKey, err.params) };
  return { ok: false, error: t("brand.actions.failed") };
}

async function invalid(): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  return { ok: false, error: t("brand.actions.invalid") };
}

function refresh() {
  revalidatePath("/katalog");
}

// --- Model renkleri (ana listeden secilir; model icinde yeni renk olusturulmaz) ---------------------

const colorIds = z.array(z.string().min(1).max(64)).min(1).max(300);

export async function addStyleColorsAction(key: string, ids: string[]): Promise<CatalogResult<{ added: number; skipped: number }>> {
  await requireSession();
  const p = z.object({ key: styleKey, ids: colorIds }).safeParse({ key, ids });
  if (!p.success) return invalid();
  try {
    const r = await addStyleColors(p.data.key, p.data.ids);
    if (r.added > 0) await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Katalog modeline renk eklendi: ${p.data.key}`, details: r });
    refresh();
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

export async function removeStyleColorsAction(key: string, ids: string[]): Promise<CatalogResult<{ removed: number }>> {
  await requireSession();
  const p = z.object({ key: styleKey, ids: colorIds }).safeParse({ key, ids });
  if (!p.success) return invalid();
  try {
    const removed = await removeStyleColors(p.data.key, p.data.ids);
    if (removed > 0) await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Katalog modelinden renk çıkarıldı: ${p.data.key}`, details: { removed } });
    refresh();
    return { ok: true, data: { removed } };
  } catch (err) {
    return fail(err);
  }
}

// --- Ana tur / marka / model ---------------------------------------------------------------------

const id64 = z.string().min(1).max(64);
const name = z.string().min(1).max(120);
const modelSchema = z.object({
  code: z.string().max(60).optional(),
  name,
  kind: z.string().max(80).optional(),
  ageGroup: z.enum(["adult", "youth", "baby"]).optional(),
  audience: z.array(z.string().max(60)).max(20).optional(),
  printPlaces: z.array(z.string().max(60)).max(20).optional(),
  mockupViews: z.array(z.string().max(60)).max(20).optional(),
  sizes: z.array(z.string().max(40)).max(80).optional(),
  sizeChart: z.record(z.string().max(40), z.object({ width: z.number(), length: z.number(), sleeve: z.number() })).optional(),
  fabric: z.string().max(600).optional(),
  fit: z.string().max(200).optional(),
  features: z.string().max(2500).optional(),
  care: z.string().max(600).optional(),
  notes: z.string().max(2500).optional(),
  taxonomyId: z.number().int().positive().nullable().optional(),
  costs: z.record(z.string().max(40), z.number().min(0).max(1000)).optional(),
  colorIds: z.array(id64).max(300).optional(),
  unavailable: z.array(z.string().max(120)).max(5000).optional(),
});

async function run<T>(fn: () => Promise<T>, label: string): Promise<CatalogResult<T>> {
  await requireSession();
  try {
    const data = await fn();
    await logActivity({ action: "edit.catalog", entityType: "settings", label });
    revalidatePath("/katalog");
    revalidatePath("/profiles");
    return { ok: true, data };
  } catch (err) {
    return fail(err);
  }
}

export async function createCategoryAction(n: string): Promise<CatalogResult<string>> {
  const p = name.safeParse(n);
  if (!p.success) return invalid();
  // Drive: <kok>/<ana tur> ve alt klasorleri (Profiles, Blank Mockups, Catalog Images, Designs); Drive yoksa atlanir
  return run(async () => {
    const id = await createCategory(p.data);
    if (await getConnectionInfo()) await ensureCategoryTree(id).catch(() => undefined);
    return id;
  }, `Katalog ana türü eklendi: ${p.data}`);
}
export async function renameCategoryAction(id: string, n: string): Promise<CatalogResult<void>> {
  const p = z.object({ id: id64, n: name }).safeParse({ id, n });
  if (!p.success) return invalid();
  return run(async () => {
    const old = await prisma.catalogCategory.findUnique({ where: { id: p.data.id }, select: { name: true } });
    await renameCategory(p.data.id, p.data.n);
    if (old && (await getConnectionInfo())) await renameCategoryFolder(old.name, p.data.n).catch(() => undefined);
  }, `Katalog ana türü yeniden adlandırıldı: ${p.data.n}`);
}
export async function deleteCategoryAction(id: string): Promise<CatalogResult<void>> {
  const p = id64.safeParse(id);
  if (!p.success) return invalid();
  return run(() => deleteCategory(p.data), "Katalog ana türü silindi");
}
export async function createBrandAction(categoryId: string, n: string): Promise<CatalogResult<string>> {
  const p = z.object({ categoryId: id64, n: name }).safeParse({ categoryId, n });
  if (!p.success) return invalid();
  return run(() => createBrand(p.data.categoryId, p.data.n), `Katalog markası eklendi: ${p.data.n}`);
}
export async function renameBrandAction(id: string, n: string): Promise<CatalogResult<void>> {
  const p = z.object({ id: id64, n: name }).safeParse({ id, n });
  if (!p.success) return invalid();
  return run(() => renameBrand(p.data.id, p.data.n), `Katalog markası yeniden adlandırıldı: ${p.data.n}`);
}
export async function deleteBrandAction(id: string): Promise<CatalogResult<void>> {
  const p = id64.safeParse(id);
  if (!p.success) return invalid();
  return run(() => deleteBrand(p.data), "Katalog markası silindi");
}
export async function createModelAction(brandId: string, input: ModelInput): Promise<CatalogResult<string>> {
  const p = z.object({ brandId: id64, input: modelSchema }).safeParse({ brandId, input });
  if (!p.success) return invalid();
  return run(() => createModel(p.data.brandId, p.data.input), `Katalog modeli eklendi: ${p.data.input.name}`);
}
export async function updateModelAction(id: string, input: ModelInput): Promise<CatalogResult<void>> {
  const p = z.object({ id: id64, input: modelSchema }).safeParse({ id, input });
  if (!p.success) return invalid();
  return run(() => updateModel(p.data.id, p.data.input), `Katalog modeli güncellendi: ${p.data.input.name}`);
}
export async function deleteModelAction(id: string): Promise<CatalogResult<void>> {
  const p = id64.safeParse(id);
  if (!p.success) return invalid();
  return run(() => deleteModel(p.data), "Katalog modeli silindi");
}

export async function setCategoryTaxonomyAction(id: string, taxonomyId: number | null): Promise<CatalogResult<void>> {
  const p = z.object({ id: id64, taxonomyId: z.number().int().positive().nullable() }).safeParse({ id, taxonomyId });
  if (!p.success) return invalid();
  return run(() => setCategoryTaxonomy(p.data.id, p.data.taxonomyId), `Ana türün Etsy kategorisi: ${p.data.taxonomyId ?? "yok"}`);
}
export async function setModelUnavailableAction(id: string, list: string[]): Promise<CatalogResult<string[]>> {
  const p = z.object({ id: id64, list: z.array(z.string().max(120)).max(5000) }).safeParse({ id, list });
  if (!p.success) return invalid();
  return run(() => setModelUnavailable(p.data.id, p.data.list), `Model beden-renk kombinasyonları güncellendi (${p.data.list.length} kapalı)`);
}
export async function setModelCostsAction(id: string, costs: Record<string, number>): Promise<CatalogResult<void>> {
  const p = z.object({ id: id64, costs: z.record(z.string().max(40), z.number().min(0).max(1000)) }).safeParse({ id, costs });
  if (!p.success) return invalid();
  return run(() => setModelCosts(p.data.id, p.data.costs), "Model maliyetleri güncellendi");
}

/** Etsy kategori listesi (yalnizca okuma; model/ana tur kategori seciminde istenince yuklenir). */
export async function loadTaxonomyAction(): Promise<TaxonomyOption[]> {
  await requireSession();
  return loadTaxonomyOptions();
}
export async function setModelTaxonomyAction(id: string, taxonomyId: number | null): Promise<CatalogResult<void>> {
  const p = z.object({ id: id64, taxonomyId: z.number().int().positive().nullable() }).safeParse({ id, taxonomyId });
  if (!p.success) return invalid();
  return run(() => setModelTaxonomy(p.data.id, p.data.taxonomyId), "Modelin Etsy kategorisi güncellendi");
}

// --- Cok modelli profil ----------------------------------------------------------------------------

const entriesSchema = z.array(z.object({ id: id64, label: z.string().max(40) })).min(1).max(10);

const maxSizeSchema = z.string().max(40).nullable().optional();
const layoutSchema = z.enum(["combined", "split"]).optional();

export async function previewProfileFromModelsAction(entries: ProfileModelEntry[], maxSize?: string | null, layout?: "combined" | "split"): Promise<CatalogResult<ComposePreview>> {
  await requireSession();
  const p = z.object({ entries: entriesSchema, maxSize: maxSizeSchema, layout: layoutSchema }).safeParse({ entries, maxSize, layout });
  if (!p.success) return invalid();
  try {
    return { ok: true, data: await previewProfileFromModels(p.data.entries, { maxSize: p.data.maxSize, layout: p.data.layout }) };
  } catch (err) {
    return fail(err);
  }
}

export async function createProfileFromModelsAction(entries: ProfileModelEntry[], name: string, maxSize?: string | null, layout?: "combined" | "split"): Promise<CatalogResult<ProfileFromStyleResult>> {
  await requireSession();
  const p = z.object({ entries: entriesSchema, name: z.string().max(80), maxSize: maxSizeSchema, layout: layoutSchema }).safeParse({ entries, name, maxSize, layout });
  if (!p.success) return invalid();
  try {
    const r = await createProfileFromModels(p.data.entries, p.data.name, { maxSize: p.data.maxSize, layout: p.data.layout });
    await logActivity({ action: "edit.profile_create", entityType: "profile", entityId: r.id, label: `Profil katalog modellerinden oluşturuldu: ${r.name}`, details: { models: p.data.entries.length } });
    revalidatePath("/profiles");
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

export async function previewProfileSyncAction(profileId: string): Promise<CatalogResult<SyncPreview>> {
  await requireSession();
  if (!id64.safeParse(profileId).success) return invalid();
  try {
    return { ok: true, data: await previewProfileSync(profileId) };
  } catch (err) {
    return fail(err);
  }
}

export async function applyProfileSyncAction(profileId: string): Promise<CatalogResult<SyncPreview>> {
  await requireSession();
  if (!id64.safeParse(profileId).success) return invalid();
  try {
    const r = await applyProfileSync(profileId);
    await logActivity({ action: "edit.profile", entityType: "profile", entityId: profileId, label: "Profil varyasyonları katalog modellerinden güncellendi", details: { changes: r.changes.join("; ").slice(0, 500) } });
    revalidatePath("/profiles", "layout");
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

export async function setProfileModelMediaAction(profileId: string, mediaId: string, on: boolean): Promise<CatalogResult<void>> {
  await requireSession();
  const p = z.object({ profileId: id64, mediaId: id64, on: z.boolean() }).safeParse({ profileId, mediaId, on });
  if (!p.success) return invalid();
  try {
    await setProfileModelMedia(p.data.profileId, p.data.mediaId, p.data.on);
    revalidatePath("/profiles", "layout");
    return { ok: true, data: undefined };
  } catch (err) {
    return fail(err);
  }
}
