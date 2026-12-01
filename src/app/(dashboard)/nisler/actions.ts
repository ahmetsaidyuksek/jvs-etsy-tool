"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { SEASON_KEYS } from "@/lib/seasons/calendar";
import { IDEA_STATUSES } from "@/lib/niche/ideas";
import { analyzeSearchBar, getNews, getTrends, type NewsItem, type SearchAnalysis, type TrendItem } from "@/lib/niche/pulse";
import { NicheError, addIdea, deleteIdea, getSearch, searchNiche, updateIdea, upsertIdea, type NicheIdeaDTO, type NicheResult } from "@/lib/niche/service";

export type NicheActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function fail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err instanceof NicheError) return { ok: false, error: t(err.key, err.params) };
  console.error("[niche]", err instanceof Error ? err.message : err);
  return { ok: false, error: t("niche.err.failed") };
}

const searchSchema = z.object({
  keyword: z.string().max(200),
  appendShirt: z.boolean(),
  minPrice: z.number().min(0).max(10_000).nullable().optional(),
  maxPrice: z.number().min(0).max(10_000).nullable().optional(),
  refresh: z.boolean().optional(),
});

/** Etsy acik aramasi (yalnizca okuma) + analiz. Magazaya hicbir sey yazilmaz. */
export async function searchNicheAction(input: z.input<typeof searchSchema>): Promise<NicheActionResult<NicheResult>> {
  await requireSession();
  const p = searchSchema.safeParse(input);
  if (!p.success) return fail(new NicheError("niche.err.empty"));
  try {
    return { ok: true, data: await searchNiche(p.data.keyword, p.data) };
  } catch (err) {
    return fail(err);
  }
}

export async function getNicheSearchAction(id: string): Promise<NicheActionResult<NicheResult | null>> {
  await requireSession();
  const p = z.string().min(1).max(64).safeParse(id);
  if (!p.success) return fail(new NicheError("niche.err.empty"));
  try {
    return { ok: true, data: await getSearch(p.data) };
  } catch (err) {
    return fail(err);
  }
}

const seasonSchema = z.enum(SEASON_KEYS).nullable();
const ideaSchema = z.object({
  keyword: z.string().min(1).max(200),
  seasonKey: seasonSchema,
  status: z.enum(IDEA_STATUSES),
  priority: z.number().int().min(1).max(3),
  notes: z.string().max(2000),
});

export async function saveNicheIdeaAction(input: z.input<typeof ideaSchema>): Promise<NicheActionResult<NicheIdeaDTO>> {
  await requireSession();
  const p = ideaSchema.safeParse(input);
  if (!p.success) return fail(new NicheError("niche.err.empty"));
  try {
    const idea = await upsertIdea(p.data);
    await logActivity({ action: "edit.niche_idea", entityType: "niche", entityId: idea.id, label: `Niş takibe alındı: ${idea.keyword}`, details: { season: idea.seasonKey ?? "", status: idea.status } });
    revalidatePath("/nisler");
    revalidatePath("/bolumler/takvim");
    revalidatePath("/");
    return { ok: true, data: idea };
  } catch (err) {
    return fail(err);
  }
}

const patchSchema = z.object({
  seasonKey: seasonSchema.optional(),
  status: z.enum(IDEA_STATUSES).optional(),
  priority: z.number().int().min(1).max(3).optional(),
  notes: z.string().max(2000).optional(),
});

export async function updateNicheIdeaAction(id: string, patch: z.input<typeof patchSchema>): Promise<NicheActionResult<NicheIdeaDTO>> {
  await requireSession();
  const pid = z.string().min(1).max(64).safeParse(id);
  const p = patchSchema.safeParse(patch);
  if (!pid.success || !p.success) return fail(new NicheError("niche.err.empty"));
  try {
    const idea = await updateIdea(pid.data, p.data);
    if (!idea) return fail(new Error("not-found"));
    await logActivity({ action: "edit.niche_idea", entityType: "niche", entityId: idea.id, label: `Niş güncellendi: ${idea.keyword}`, details: { ...p.data, notes: p.data.notes !== undefined ? "…" : undefined } });
    revalidatePath("/nisler");
    revalidatePath("/bolumler/takvim");
    revalidatePath("/");
    return { ok: true, data: idea };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteNicheIdeaAction(id: string): Promise<NicheActionResult<null>> {
  await requireSession();
  const pid = z.string().min(1).max(64).safeParse(id);
  if (!pid.success) return fail(new NicheError("niche.err.empty"));
  try {
    const removed = await deleteIdea(pid.data);
    if (removed) await logActivity({ action: "edit.niche_idea_remove", entityType: "niche", entityId: pid.data, label: `Niş takipten çıkarıldı: ${removed.keyword}` });
    revalidatePath("/nisler");
    revalidatePath("/bolumler/takvim");
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (err) {
    return fail(err);
  }
}

/** Fikirlere ekle (takvimdeki +, Prompt uretici): varsa dokunmaz, yoksa "Fikir" durumunda ekler. */
export async function addIdeaAction(keyword: string, seasonKey: string | null): Promise<NicheActionResult<{ idea: NicheIdeaDTO; created: boolean }>> {
  await requireSession();
  const p = z.object({ keyword: z.string().min(2).max(200), seasonKey: seasonSchema }).safeParse({ keyword, seasonKey });
  if (!p.success) return fail(new NicheError("niche.err.empty"));
  try {
    const r = await addIdea(p.data.keyword, p.data.seasonKey);
    if (r.created) await logActivity({ action: "edit.niche_idea", entityType: "niche", entityId: r.idea.id, label: `Fikirlere eklendi: ${r.idea.keyword}`, details: { season: r.idea.seasonKey ?? "" } });
    revalidatePath("/nisler");
    revalidatePath("/bolumler/takvim");
    revalidatePath("/studyo/prompt");
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

// --- Nabiz: trendler, haberler, arama cubugu (ucretsiz acik kaynaklar; yalnizca okuma) -----------

export async function getTrendsAction(): Promise<NicheActionResult<TrendItem[]>> {
  await requireSession();
  try {
    return { ok: true, data: await getTrends("US") };
  } catch (err) {
    return pulseFail(err);
  }
}

export async function getNewsAction(query: string): Promise<NicheActionResult<NewsItem[]>> {
  await requireSession();
  const p = z.string().max(120).safeParse(query);
  if (!p.success) return pulseFail(null);
  try {
    return { ok: true, data: await getNews(p.data) };
  } catch (err) {
    return pulseFail(err);
  }
}

export async function analyzeSearchBarAction(keyword: string): Promise<NicheActionResult<SearchAnalysis>> {
  await requireSession();
  const p = z.string().trim().min(1).max(60).safeParse(keyword);
  if (!p.success) return pulseFail(null);
  try {
    return { ok: true, data: await analyzeSearchBar(p.data) };
  } catch (err) {
    return pulseFail(err);
  }
}

async function pulseFail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err) console.error("[niche pulse]", err instanceof Error ? err.message : err);
  return { ok: false, error: t("nichePulse.failed") };
}
