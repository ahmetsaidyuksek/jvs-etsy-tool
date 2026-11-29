"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { BgProviderError, isBgProvider } from "@/lib/studio/bg-providers";
import { GeminiError } from "@/lib/studio/gemini";
import { ASPECT_RATIOS, VARIANTS, type Variant } from "@/lib/studio/prompt-core";
import { IMAGE_SIZES } from "@/lib/studio/pricing";
import {
  StudioError,
  addManualPrompt,
  deleteImages,
  deletePrompts,
  deleteSpec,
  generatePrompts,
  generatePromptsForIdeas,
  generateStudioImage,
  markExported,
  removeBackgroundApi,
  saveSpec,
  saveStudioSettings,
  updatePrompt,
  type SpecInput,
  type StudioImageDTO,
  type StudioSettings,
} from "@/lib/studio/service";

export type StudioResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function fail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err instanceof StudioError) return { ok: false, error: t(err.key as TranslationKey, err.params) };
  if (err instanceof GeminiError) return { ok: false, error: `${t(err.key as TranslationKey)} ${err.message}`.trim().slice(0, 400) };
  if (err instanceof BgProviderError) return { ok: false, error: err.message.slice(0, 400) };
  return { ok: false, error: err instanceof Error && err.message ? err.message.slice(0, 300) : t("studio.err.api") };
}
async function invalid(): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  return { ok: false, error: t("studio.err.invalid") };
}
const refresh = () => {
  for (const p of ["/studyo/prompt", "/studyo/uret", "/studyo/temizle", "/studyo/setler"]) revalidatePath(p);
};

const id64 = z.string().min(1).max(64);
const ids = z.array(id64).min(1).max(500);
const reqSchema = z.object({
  keyword: z.string().trim().min(2).max(120),
  count: z.number().int().min(1).max(20),
  styles: z.array(z.string().max(40)).max(14),
  audience: z.string().max(60),
  includeText: z.boolean(),
  textHint: z.string().max(300),
  notes: z.string().max(600),
  specId: id64.nullish(),
});

export async function generatePromptsAction(input: z.input<typeof reqSchema>): Promise<StudioResult<number>> {
  await requireSession();
  const p = reqSchema.safeParse(input);
  if (!p.success) return invalid();
  try {
    const n = await generatePrompts({ ...p.data, specId: p.data.specId ?? null });
    await logActivity({ action: "studio.prompts", entityType: "settings", label: `Tasarım prompt'u üretildi: ${p.data.keyword} (${n})`, details: { count: n } });
    refresh();
    return { ok: true, data: n };
  } catch (err) {
    return fail(err);
  }
}

const bulkSchema = z.object({ ideaIds: ids, perIdea: z.number().int().min(1).max(10), base: reqSchema.omit({ keyword: true, count: true, specId: true }) });

export async function generatePromptsForIdeasAction(input: z.input<typeof bulkSchema>): Promise<StudioResult<{ keyword: string; created: number; error?: string }[]>> {
  await requireSession();
  const p = bulkSchema.safeParse(input);
  if (!p.success) return invalid();
  try {
    const r = await generatePromptsForIdeas(p.data.ideaIds, p.data.perIdea, p.data.base);
    await logActivity({ action: "studio.prompts", entityType: "settings", label: `Takip listesinden toplu prompt üretildi (${r.reduce((a, x) => a + x.created, 0)})`, details: { ideas: r.length } });
    refresh();
    return { ok: true, data: r };
  } catch (err) {
    return fail(err);
  }
}

export async function addManualPromptAction(input: { keyword: string; title: string; prompt: string; text: string; placement: string; specId?: string | null }): Promise<StudioResult<string>> {
  await requireSession();
  try {
    const id = await addManualPrompt(input);
    refresh();
    return { ok: true, data: id };
  } catch (err) {
    return fail(err);
  }
}

export async function updatePromptAction(id: string, patch: { title?: string; prompt?: string; text?: string; placement?: string; status?: string }): Promise<StudioResult> {
  await requireSession();
  if (!id64.safeParse(id).success) return invalid();
  try {
    await updatePrompt(id, patch);
    refresh();
    return { ok: true, data: null };
  } catch (err) {
    return fail(err);
  }
}

export async function deletePromptsAction(list: string[]): Promise<StudioResult<number>> {
  await requireSession();
  const p = ids.safeParse(list);
  if (!p.success) return invalid();
  try {
    const n = await deletePrompts(p.data);
    refresh();
    return { ok: true, data: n };
  } catch (err) {
    return fail(err);
  }
}

const genSchema = z.object({
  promptId: id64,
  variant: z.enum(VARIANTS),
  imageModel: z.string().regex(/^[a-z0-9.\-]{3,80}$/i).optional(),
  imageSize: z.enum(IMAGE_SIZES as unknown as [string, ...string[]]).optional(),
  aspectRatio: z.enum(ASPECT_RATIOS).optional(),
  /** Kisisellestirmeli ornek surum: specin ornek set sirasi (bos = sablon) */
  sample: z.number().int().min(0).max(9).nullish(),
});

/** Tek gorsel (bir prompt x bir varyant). Istemci sirayla cagirir. */
export async function generateImageAction(input: z.input<typeof genSchema>): Promise<StudioResult<StudioImageDTO>> {
  await requireSession();
  const p = genSchema.safeParse(input);
  if (!p.success) return invalid();
  try {
    const img = await generateStudioImage(p.data.promptId, p.data.variant as Variant, {
      ...(p.data.imageModel ? { imageModel: p.data.imageModel } : {}),
      ...(p.data.imageSize ? { imageSize: p.data.imageSize as StudioSettings["imageSize"] } : {}),
      ...(p.data.aspectRatio ? { aspectRatio: p.data.aspectRatio } : {}),
    }, p.data.sample ?? null);
    refresh();
    return { ok: true, data: img };
  } catch (err) {
    refresh();
    return fail(err);
  }
}

export async function deleteImagesAction(list: string[]): Promise<StudioResult<number>> {
  await requireSession();
  const p = ids.safeParse(list);
  if (!p.success) return invalid();
  try {
    const n = await deleteImages(p.data);
    refresh();
    return { ok: true, data: n };
  } catch (err) {
    return fail(err);
  }
}

export async function markExportedAction(list: string[], skuId: string): Promise<StudioResult> {
  await requireSession();
  const p = z.object({ list: ids, skuId: id64 }).safeParse({ list, skuId });
  if (!p.success) return invalid();
  await markExported(p.data.list, p.data.skuId);
  await logActivity({ action: "studio.export", entityType: "sku", entityId: p.data.skuId, label: `Stüdyo tasarımları SKU olarak bölüme aktarıldı (${p.data.list.length})` });
  refresh();
  return { ok: true, data: null };
}

export async function removeBackgroundApiAction(id: string, provider: string): Promise<StudioResult<StudioImageDTO>> {
  await requireSession();
  if (!id64.safeParse(id).success || !isBgProvider(provider)) return invalid();
  try {
    const img = await removeBackgroundApi(id, provider);
    refresh();
    return { ok: true, data: img };
  } catch (err) {
    return fail(err);
  }
}

const specSchema = z.object({
  name: z.string().min(1).max(100),
  kind: z.enum(["single", "multi", "personal"]),
  parts: z.array(z.object({ placement: z.string().max(40), note: z.string().max(300) })).max(10),
  fields: z.array(z.object({ label: z.string().max(60), example: z.string().max(80), maxChars: z.number().int().min(1).max(256), required: z.boolean(), placeholder: z.string().max(40).optional() })).max(12),
  samples: z.array(z.record(z.string().max(40), z.string().max(80))).max(10).optional(),
  promptNotes: z.string().max(1200),
  instructions: z.string().max(1200).optional(),
});

export async function saveSpecAction(id: string | null, input: SpecInput): Promise<StudioResult<string>> {
  await requireSession();
  const p = specSchema.safeParse(input);
  if (!p.success || (id !== null && !id64.safeParse(id).success)) return invalid();
  try {
    const sid = await saveSpec(id, p.data);
    refresh();
    return { ok: true, data: sid };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteSpecAction(id: string): Promise<StudioResult> {
  await requireSession();
  if (!id64.safeParse(id).success) return invalid();
  await deleteSpec(id);
  refresh();
  return { ok: true, data: null };
}

export async function saveStudioSettingsAction(s: StudioSettings): Promise<StudioResult> {
  await requireSession();
  try {
    await saveStudioSettings(s);
    refresh();
    revalidatePath("/settings");
    return { ok: true, data: null };
  } catch (err) {
    return fail(err);
  }
}
