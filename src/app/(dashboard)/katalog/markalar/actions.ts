"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { CatalogError, addStyleColorsToLibrary, addStyleToStock, createProfileFromStyle, type ProfileFromStyleResult, type StockAddResult } from "@/lib/brand-catalog/service";
import { UploadError } from "@/lib/mockup-library/service";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";

export type CatalogResult<T> = { ok: true; data: T } | { ok: false; error: string };

const input = z.object({ styleKey: z.string().min(1).max(40), colors: z.array(z.string().min(1).max(60)).min(1).max(120) });

async function fail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err instanceof CatalogError) return { ok: false, error: t(err.key as TranslationKey, err.params) };
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: t("brand.actions.failed") };
}

async function check(styleKey: string, colors: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = input.safeParse({ styleKey, colors });
  if (p.success) return { ok: true };
  const { t } = await getT();
  return { ok: false, error: colors.length === 0 ? t("brand.err.pickColors") : t("brand.actions.invalid") };
}

export async function addColorsToLibraryAction(styleKey: string, colors: string[]): Promise<CatalogResult<{ added: number; skipped: number }>> {
  await requireSession();
  const c = await check(styleKey, colors);
  if (!c.ok) return c;
  try {
    const r = await addStyleColorsToLibrary(styleKey, colors);
    await logActivity({ action: "edit.catalog_colors", entityType: "settings", label: `Marka kataloğundan boş mockup rengi eklendi: ${styleKey}`, details: { added: r.added.length, skipped: r.skipped.length } });
    revalidatePath("/bos-mockuplar");
    revalidatePath("/katalog/markalar");
    return { ok: true, data: { added: r.added.length, skipped: r.skipped.length } };
  } catch (err) {
    return fail(err);
  }
}

export async function addToStockAction(styleKey: string, colors: string[]): Promise<CatalogResult<StockAddResult>> {
  await requireSession();
  const c = await check(styleKey, colors);
  if (!c.ok) return c;
  try {
    const r = await addStyleToStock(styleKey, colors);
    await logActivity({ action: "edit.catalog_stock", entityType: "settings", label: `Marka kataloğundan stoğa eklendi: ${r.productName}`, details: { created: r.productCreated, added: r.added, skipped: r.skipped } });
    revalidatePath("/satislar/stok");
    revalidatePath("/katalog/markalar");
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

export async function createProfileFromStyleAction(styleKey: string, colors: string[]): Promise<CatalogResult<ProfileFromStyleResult>> {
  await requireSession();
  const c = await check(styleKey, colors);
  if (!c.ok) return c;
  try {
    const r = await createProfileFromStyle(styleKey, colors);
    await logActivity({ action: "edit.profile_create", entityType: "profile", entityId: r.id, label: `Profil marka kataloğundan oluşturuldu: ${r.name}`, details: { style: styleKey, colors: colors.length, stockRule: r.linkedStock } });
    revalidatePath("/profiles");
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}
