"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { parseAdsPaste, type AdsParsedRow } from "@/lib/sales/ads-parse";
import { deleteAdsImport, previewAds, saveAdsImport, syncSales, type AdsImport } from "@/lib/sales/service";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";

export type SalesResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function failMsg(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  const msg = err instanceof Error ? err.message : "";
  return { ok: false, error: msg ? `${t("sales2.err.failed")} (${msg.slice(0, 160)})` : t("sales2.err.failed") };
}

/** Etsy'den siparisleri okur (yalnizca GET) ve saklar. */
export async function syncSalesAction(): Promise<SalesResult<{ orders: number; items: number }>> {
  await requireSession();
  try {
    const r = await syncSales();
    await logActivity({ action: "sync.sales", entityType: "settings", label: `Synced sales from Etsy (${r.orders} order${r.orders === 1 ? "" : "s"})`, details: r });
    revalidatePath("/satislar");
    return { ok: true, data: r };
  } catch (err) {
    return failMsg(err);
  }
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);

/** Yapistirilan Ads tablosunu ayristirir ve ilanlarla eslestirir (kaydetmez). */
export async function previewAdsAction(text: string): Promise<SalesResult<{ rows: (AdsParsedRow & { matchedId: string | null })[]; skipped: number }>> {
  await requireSession();
  if (typeof text !== "string" || text.length > 500_000) return { ok: false, error: "too long" };
  const parsed = parseAdsPaste(text);
  if (parsed.error) {
    const { t } = await getT();
    return { ok: false, error: t(`sales2.ads.err.${parsed.error}` as TranslationKey) };
  }
  return { ok: true, data: { rows: await previewAds(parsed.rows), skipped: parsed.skipped } };
}

export async function saveAdsAction(start: string, end: string, text: string): Promise<SalesResult<AdsImport>> {
  await requireSession();
  const p = z.object({ start: dateSchema, end: dateSchema }).safeParse({ start, end });
  if (!p.success || p.data.start > p.data.end) return { ok: false, error: "date" };
  const parsed = parseAdsPaste(text);
  if (parsed.error) return { ok: false, error: parsed.error };
  const r = await saveAdsImport(toDate(p.data.start), toDate(p.data.end), parsed.rows);
  await logActivity({ action: "sync.ads", entityType: "settings", label: `Added Etsy Ads report for ${p.data.start} – ${p.data.end}`, details: { rows: r.rows, matched: r.matched, spendCents: r.spendCents } });
  revalidatePath("/satislar");
  return { ok: true, data: r };
}

export async function deleteAdsAction(start: string, end: string): Promise<SalesResult<number>> {
  await requireSession();
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return { ok: false, error: "date" };
  const n = await deleteAdsImport(s, e);
  revalidatePath("/satislar");
  return { ok: true, data: n };
}
