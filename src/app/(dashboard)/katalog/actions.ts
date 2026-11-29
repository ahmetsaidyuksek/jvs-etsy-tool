"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import {
  CatalogError,
  addStyleColors,
  addStyleColorsToLibrary,
  copyStyleColors,
  createProfileFromStyle,
  deleteStyleColors,
  updateStyleColor,
  type ProfileFromStyleResult,
} from "@/lib/brand-catalog/service";
import { UploadError } from "@/lib/mockup-library/service";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";

export type CatalogResult<T> = { ok: true; data: T } | { ok: false; error: string };

const styleKey = z.string().min(1).max(60);
const colorNames = z.array(z.string().min(1).max(60)).min(1).max(150);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const shade = z.enum(["light", "dark"]);

async function fail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err instanceof CatalogError) return { ok: false, error: t(err.key as TranslationKey, err.params) };
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: t("brand.actions.failed") };
}

async function invalid(): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  return { ok: false, error: t("brand.actions.invalid") };
}

function refresh() {
  revalidatePath("/katalog");
}

// --- Model renkleri ------------------------------------------------------------------------------

export async function addStyleColorsAction(key: string, items: { name: string; hex?: string | null; shade?: "light" | "dark" | null }[]): Promise<CatalogResult<{ added: number; skipped: number }>> {
  await requireSession();
  const p = z.object({ key: styleKey, items: z.array(z.object({ name: z.string().max(60), hex: hex.nullish(), shade: shade.nullish() })).min(1).max(150) }).safeParse({ key, items });
  if (!p.success) return invalid();
  try {
    const r = await addStyleColors(p.data.key, p.data.items);
    if (r.added > 0) await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Katalog modeline renk eklendi: ${p.data.key}`, details: r });
    refresh();
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

export async function updateStyleColorAction(id: string, patch: { name?: string; hex?: string | null; shade?: "light" | "dark" }): Promise<CatalogResult<null>> {
  await requireSession();
  const p = z.object({ id: z.string().min(1).max(64), patch: z.object({ name: z.string().max(60).optional(), hex: hex.nullable().optional(), shade: shade.optional() }) }).safeParse({ id, patch });
  if (!p.success) return invalid();
  try {
    await updateStyleColor(p.data.id, p.data.patch);
    refresh();
    return { ok: true, data: null };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteStyleColorsAction(key: string, ids: string[]): Promise<CatalogResult<{ deleted: number }>> {
  await requireSession();
  const p = z.object({ key: styleKey, ids: z.array(z.string().min(1).max(64)).min(1).max(200) }).safeParse({ key, ids });
  if (!p.success) return invalid();
  try {
    const deleted = await deleteStyleColors(p.data.key, p.data.ids);
    await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Katalog modelinden renk silindi: ${p.data.key}`, details: { deleted } });
    refresh();
    return { ok: true, data: { deleted } };
  } catch (err) {
    return fail(err);
  }
}

export async function copyStyleColorsAction(fromKey: string, toKey: string): Promise<CatalogResult<{ added: number; skipped: number }>> {
  await requireSession();
  const p = z.object({ fromKey: styleKey, toKey: styleKey }).safeParse({ fromKey, toKey });
  if (!p.success || p.data.fromKey === p.data.toKey) return invalid();
  try {
    const r = await copyStyleColors(p.data.fromKey, p.data.toKey);
    await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Katalog renkleri kopyalandı: ${p.data.fromKey} → ${p.data.toKey}`, details: r });
    refresh();
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

// --- Secili renklerle islemler -------------------------------------------------------------------

export async function addColorsToLibraryAction(key: string, colors: string[]): Promise<CatalogResult<{ added: number; skipped: number }>> {
  await requireSession();
  const p = z.object({ key: styleKey, colors: colorNames }).safeParse({ key, colors });
  if (!p.success) return colors.length === 0 ? fail(new CatalogError("brand.err.pickColors")) : invalid();
  try {
    const r = await addStyleColorsToLibrary(p.data.key, p.data.colors);
    await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Katalogdan mockup şablonu rengi eklendi: ${p.data.key}`, details: { added: r.added.length, skipped: r.skipped.length } });
    revalidatePath("/bos-mockuplar");
    refresh();
    return { ok: true, data: { added: r.added.length, skipped: r.skipped.length } };
  } catch (err) {
    return fail(err);
  }
}

export async function createProfileFromStyleAction(key: string, colors: string[]): Promise<CatalogResult<ProfileFromStyleResult>> {
  await requireSession();
  const p = z.object({ key: styleKey, colors: colorNames }).safeParse({ key, colors });
  if (!p.success) return colors.length === 0 ? fail(new CatalogError("brand.err.pickColors")) : invalid();
  try {
    const r = await createProfileFromStyle(p.data.key, p.data.colors);
    await logActivity({ action: "edit.profile_create", entityType: "profile", entityId: r.id, label: `Profil katalogdan oluşturuldu: ${r.name}`, details: { style: p.data.key, colors: p.data.colors.length } });
    revalidatePath("/profiles");
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}
