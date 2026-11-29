// Tasarim studyosu (sunucu): ayarlar, set/kisisellestirme tanimlari, prompt uretimi (Gemini metin), gorsel uretimi (Gemini gorsel),
// Drive'a kayit ve istege bagli harici arka plan kaldirma. Etsy'ye hicbir sey gonderilmez.
import "server-only";
import { prisma } from "@/lib/db";
import { downloadFile, trashFile, uploadServerFile } from "@/lib/drive/client";
import { getConnectionInfo } from "@/lib/drive/connection";
import { ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { GeminiError, generateImage, generateText } from "./gemini";
import { DEFAULT_IMAGE_MODEL, DEFAULT_TEXT_MODEL, IMAGE_MODELS, IMAGE_SIZES, TEXT_MODELS, imageCost, type ImageSize } from "./pricing";
import {
  ASPECT_RATIOS,
  PROMPT_SYSTEM,
  VARIANT_BG,
  buildPromptUser,
  imagePrompt,
  parsePromptDrafts,
  personalizationInstructions,
  placeholdersOf,
  sampleEditPrompt,
  sampleLabel,
  variantEditPrompt,
  type PromptRequest,
  type SpecLite,
  type SpecSample,
  type Variant,
} from "./prompt-core";
import { removeBackgroundWith, type BgProvider } from "./bg-providers";

export class StudioError extends Error {
  constructor(
    readonly key: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "StudioError";
  }
}

// --- Ayarlar -------------------------------------------------------------------------------------------

export type StudioSettings = { textModel: string; imageModel: string; imageSize: ImageSize; aspectRatio: string };
const KEYS = { textModel: "studio_text_model", imageModel: "studio_image_model", imageSize: "studio_image_size", aspectRatio: "studio_aspect_ratio" } as const;
const MODEL_RE = /^[a-z0-9.\-]{3,80}$/i;

export async function getStudioSettings(): Promise<StudioSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const size = m.get(KEYS.imageSize);
  const ar = m.get(KEYS.aspectRatio);
  return {
    textModel: MODEL_RE.test(m.get(KEYS.textModel) ?? "") ? m.get(KEYS.textModel)! : DEFAULT_TEXT_MODEL,
    imageModel: MODEL_RE.test(m.get(KEYS.imageModel) ?? "") ? m.get(KEYS.imageModel)! : DEFAULT_IMAGE_MODEL,
    imageSize: (IMAGE_SIZES as readonly string[]).includes(size ?? "") ? (size as ImageSize) : "2K",
    aspectRatio: (ASPECT_RATIOS as readonly string[]).includes(ar ?? "") ? ar! : "1:1",
  };
}

export async function saveStudioSettings(s: StudioSettings): Promise<void> {
  if (!MODEL_RE.test(s.textModel) || !MODEL_RE.test(s.imageModel)) throw new StudioError("studio.err.model");
  const entries: [string, string][] = [
    [KEYS.textModel, s.textModel],
    [KEYS.imageModel, s.imageModel],
    [KEYS.imageSize, (IMAGE_SIZES as readonly string[]).includes(s.imageSize) ? s.imageSize : "2K"],
    [KEYS.aspectRatio, (ASPECT_RATIOS as readonly string[]).includes(s.aspectRatio) ? s.aspectRatio : "1:1"],
  ];
  for (const [key, value] of entries) await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export const KNOWN_MODELS = { image: IMAGE_MODELS.map((m) => m.id), text: TEXT_MODELS.map((m) => m.id) };

// --- Set / kisisellestirme tanimlari --------------------------------------------------------------------

export type SpecDTO = SpecLite & { id: string; instructions: string; promptCount: number; updatedAt: string };

function parseJson<T>(raw: string, fallback: T): T {
  try {
    const v = JSON.parse(raw) as unknown;
    return (Array.isArray(v) ? v : fallback) as T;
  } catch {
    return fallback;
  }
}

const asKind = (v: string): SpecLite["kind"] => (v === "single" || v === "personal" ? v : "multi");

function parseSamples(raw: string): SpecSample[] {
  return parseJson<unknown[]>(raw, [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x))
    .map((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, 80)])))
    .slice(0, 10);
}

function toSpec(r: { id: string; name: string; kind: string; parts: string; fields: string; promptNotes: string; instructions: string; samples?: string; updatedAt: Date; _count?: { prompts: number } }): SpecDTO {
  return {
    samples: parseSamples(r.samples ?? "[]"),
    id: r.id,
    name: r.name,
    kind: asKind(r.kind),
    parts: parseJson<SpecLite["parts"]>(r.parts, []),
    fields: parseJson<SpecLite["fields"]>(r.fields, []),
    promptNotes: r.promptNotes,
    instructions: r.instructions,
    promptCount: r._count?.prompts ?? 0,
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listSpecs(): Promise<SpecDTO[]> {
  const rows = await prisma.designSpec.findMany({ orderBy: { updatedAt: "desc" }, include: { _count: { select: { prompts: true } } } });
  return rows.map(toSpec);
}

export type SpecInput = { name: string; kind: SpecLite["kind"]; parts: SpecLite["parts"]; fields: SpecLite["fields"]; promptNotes: string; instructions?: string; samples?: SpecSample[] };

function specData(i: SpecInput) {
  const name = i.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) throw new StudioError("studio.err.name");
  const parts = i.parts.filter((p) => p.placement.trim()).slice(0, 8).map((p) => ({ placement: p.placement.trim().slice(0, 30), note: p.note.trim().slice(0, 200) }));
  const fields = i.fields
    .filter((f) => f.label.trim())
    .slice(0, 10)
    .map((f) => ({
      label: f.label.trim().slice(0, 40),
      example: f.example.trim().slice(0, 60),
      maxChars: Math.max(1, Math.min(256, Math.round(f.maxChars) || 20)),
      required: Boolean(f.required),
      placeholder: (f.placeholder ?? "").trim().toUpperCase().replace(/[^A-Z0-9 ]+/g, "").slice(0, 24),
    }));
  const instructions = (i.instructions?.trim() || personalizationInstructions(fields)).slice(0, 1024);
  // Ornek setler yalnizca alanlarin yer tutuculariyla; bos setler atilir
  const phs = placeholdersOf(fields);
  const samples = (i.samples ?? [])
    .map((smp) => Object.fromEntries(phs.map((ph) => [ph, (smp[ph] ?? "").trim().slice(0, 80)]).filter(([, v]) => v)))
    .filter((smp) => Object.keys(smp).length > 0)
    .slice(0, 10);
  return { name, kind: i.kind, parts: JSON.stringify(parts), fields: JSON.stringify(fields), promptNotes: i.promptNotes.trim().slice(0, 1000), instructions, samples: JSON.stringify(samples) };
}

export async function saveSpec(id: string | null, input: SpecInput): Promise<string> {
  const data = specData(input);
  const clash = await prisma.designSpec.findFirst({ where: { name: data.name, ...(id ? { id: { not: id } } : {}) } });
  if (clash) throw new StudioError("studio.err.nameTaken", { name: data.name });
  if (id) return (await prisma.designSpec.update({ where: { id }, data })).id;
  return (await prisma.designSpec.create({ data })).id;
}

export async function deleteSpec(id: string): Promise<void> {
  await prisma.designSpec.deleteMany({ where: { id } });
}

async function specLite(id: string | null | undefined): Promise<(SpecLite & { id: string }) | null> {
  if (!id) return null;
  const r = await prisma.designSpec.findUnique({ where: { id } });
  return r ? { ...toSpec(r) } : null;
}

// --- Prompt'lar ------------------------------------------------------------------------------------------

export type PromptDTO = {
  id: string;
  keyword: string;
  title: string;
  prompt: string;
  style: string;
  text: string;
  placement: string;
  status: string;
  source: string;
  specId: string | null;
  specName: string | null;
  ideaId: string | null;
  imageCount: number;
  /** Kisisellestirmeli set ise yer tutucular ve ornek set sayisi */
  placeholders: string[];
  sampleCount: number;
  createdAt: string;
};

export async function listPrompts(opts: { status?: string | null; take?: number } = {}): Promise<PromptDTO[]> {
  const rows = await prisma.designPrompt.findMany({
    where: opts.status ? { status: opts.status } : { status: { not: "archived" } },
    orderBy: { createdAt: "desc" },
    take: Math.min(opts.take ?? 300, 1000),
    include: { spec: { select: { name: true, kind: true, fields: true, samples: true } }, _count: { select: { images: true } } },
  });
  return rows.map((r) => {
    const personal = r.spec?.kind === "personal";
    const fields = personal ? parseJson<SpecLite["fields"]>(r.spec!.fields, []) : [];
    return {
    id: r.id,
    keyword: r.keyword,
    title: r.title,
    prompt: r.prompt,
    style: r.style,
    text: r.text,
    placement: r.placement,
    status: r.status,
    source: r.source,
    specId: r.specId,
    specName: r.spec?.name ?? null,
    ideaId: r.ideaId,
    imageCount: r._count.images,
    placeholders: personal ? placeholdersOf(fields) : [],
    sampleCount: personal ? parseSamples(r.spec!.samples).length : 0,
    createdAt: r.createdAt.toISOString(),
    };
  });
}

/** Gemini metin modeliyle prompt uretir ve kaydeder. Doner: kaydedilen prompt sayisi. */
export async function generatePrompts(req: PromptRequest & { specId?: string | null; ideaId?: string | null }, settings?: StudioSettings): Promise<number> {
  const s = settings ?? (await getStudioSettings());
  const spec = await specLite(req.specId);
  const raw = await generateText({ model: s.textModel, system: PROMPT_SYSTEM, user: buildPromptUser({ ...req, spec }), json: true });
  const drafts = parsePromptDrafts(raw);
  if (drafts.length === 0) throw new StudioError("studio.err.noPrompts");
  await prisma.designPrompt.createMany({
    data: drafts.map((d) => ({ keyword: req.keyword.trim().slice(0, 120), title: d.title, prompt: d.prompt, style: d.style, text: d.text, placement: d.placement, specId: spec?.id ?? null, ideaId: req.ideaId ?? null, source: "ai" })),
  });
  return drafts.length;
}

/** Takip listesindeki nisler icin toplu prompt: her nis icin `perIdea` prompt. Doner: nis basina sonuc. */
export async function generatePromptsForIdeas(ideaIds: string[], perIdea: number, base: Omit<PromptRequest, "keyword" | "count">): Promise<{ keyword: string; created: number; error?: string }[]> {
  const ideas = await prisma.nicheIdea.findMany({ where: { id: { in: ideaIds } }, select: { id: true, keyword: true } });
  const settings = await getStudioSettings();
  const out: { keyword: string; created: number; error?: string }[] = [];
  for (const idea of ideas) {
    try {
      const created = await generatePrompts({ ...base, keyword: idea.keyword, count: perIdea, ideaId: idea.id }, settings);
      out.push({ keyword: idea.keyword, created });
    } catch (err) {
      out.push({ keyword: idea.keyword, created: 0, error: err instanceof GeminiError || err instanceof StudioError ? err.message : "error" });
    }
  }
  return out;
}

export async function addManualPrompt(input: { keyword: string; title: string; prompt: string; text: string; placement: string; specId?: string | null }): Promise<string> {
  const prompt = input.prompt.trim();
  if (prompt.length < 10) throw new StudioError("studio.err.promptShort");
  return (
    await prisma.designPrompt.create({
      data: { keyword: input.keyword.trim().slice(0, 120), title: input.title.trim().slice(0, 80), prompt: prompt.slice(0, 2000), text: input.text.trim().slice(0, 200), placement: input.placement || "front", specId: input.specId || null, source: "manual" },
    })
  ).id;
}

export async function updatePrompt(id: string, patch: { title?: string; prompt?: string; text?: string; placement?: string; status?: string }): Promise<void> {
  const data: Record<string, string> = {};
  if (patch.title !== undefined) data.title = patch.title.trim().slice(0, 80);
  if (patch.prompt !== undefined) {
    if (patch.prompt.trim().length < 10) throw new StudioError("studio.err.promptShort");
    data.prompt = patch.prompt.trim().slice(0, 2000);
  }
  if (patch.text !== undefined) data.text = patch.text.trim().slice(0, 200);
  if (patch.placement !== undefined) data.placement = patch.placement;
  if (patch.status !== undefined && ["new", "generated", "archived"].includes(patch.status)) data.status = patch.status;
  await prisma.designPrompt.update({ where: { id }, data });
}

export async function deletePrompts(ids: string[]): Promise<number> {
  return (await prisma.designPrompt.deleteMany({ where: { id: { in: ids } } })).count;
}

// --- Gorseller -------------------------------------------------------------------------------------------

export type StudioImageDTO = {
  id: string;
  promptId: string | null;
  promptTitle: string;
  promptText: string;
  variant: string;
  model: string;
  imageSize: string;
  background: string;
  status: string;
  error: string | null;
  costUsd: number;
  hasFile: boolean;
  exportedSkuId: string | null;
  /** Kisisellestirmeli ornek surum etiketi; null = sablon / normal tasarim */
  sampleLabel: string | null;
  createdAt: string;
};

export async function listImages(opts: { status?: string | null; take?: number } = {}): Promise<StudioImageDTO[]> {
  const rows = await prisma.studioImage.findMany({
    where: opts.status ? { status: opts.status } : {},
    orderBy: { createdAt: "desc" },
    take: Math.min(opts.take ?? 300, 1000),
    include: { prompt: { select: { title: true, text: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    promptId: r.promptId,
    promptTitle: r.prompt?.title ?? "",
    promptText: r.prompt?.text ?? "",
    variant: r.variant,
    model: r.model,
    imageSize: r.imageSize,
    background: r.background,
    status: r.status,
    error: r.error,
    costUsd: r.costUsd,
    hasFile: Boolean(r.driveFileId),
    exportedSkuId: r.exportedSkuId,
    sampleLabel: r.sampleLabel,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function spentUsd(sinceDays = 30): Promise<{ total: number; images: number }> {
  const since = new Date(Date.now() - sinceDays * 86_400_000);
  const agg = await prisma.studioImage.aggregate({ where: { createdAt: { gte: since } }, _sum: { costUsd: true }, _count: { _all: true } });
  return { total: Math.round((agg._sum.costUsd ?? 0) * 10000) / 10000, images: agg._count._all };
}

const extOf = (mime: string) => (mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png");
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "tasarim";

async function storeImage(data: Buffer, mimeType: string, baseName: string): Promise<string> {
  if (!(await getConnectionInfo())) throw new StudioError("studio.err.drive");
  const folder = await ensureFeatureFolder("studio");
  const { id } = await uploadServerFile({ name: `${safeName(baseName)} - ${Date.now().toString(36)}.${extOf(mimeType)}`, parentId: folder, mimeType, data });
  return id;
}

/**
 * Prompt'tan bir varyant uretir. Ayni prompt icin daha once uretilmis bir sablon gorsel varsa, tutarlilik icin o gorsel duzenlenerek
 * (yeniden renklendirilerek) uretilir; yoksa metinden uretilir. Kisisellestirmeli setlerde tasarim sabit yer tutucularla (NAME, YEAR...)
 * sablon olarak uretilir. `sampleIndex` verilirse o varyantin sablonundaki yer tutucular ornek degerlerle degistirilir.
 */
export async function generateStudioImage(promptId: string, variant: Variant, opts: Partial<StudioSettings> = {}, sampleIndex: number | null = null): Promise<StudioImageDTO> {
  const p = await prisma.designPrompt.findUnique({ where: { id: promptId }, include: { spec: true } });
  if (!p) throw new StudioError("studio.err.notFound");
  const s = { ...(await getStudioSettings()), ...opts };
  const personal = p.spec?.kind === "personal";
  const placeholders = personal ? placeholdersOf(parseJson<SpecLite["fields"]>(p.spec!.fields, [])) : [];
  let sample: SpecSample | null = null;
  if (sampleIndex !== null) {
    sample = personal ? (parseSamples(p.spec!.samples)[sampleIndex] ?? null) : null;
    if (!sample) throw new StudioError("studio.err.noSample");
  }

  const download = async (fileId: string, mime: string) => {
    const f = await downloadFile(fileId, 40 * 1024 * 1024);
    return { data: f.body, mimeType: mime || f.contentType };
  };
  let input: { data: Buffer; mimeType: string } | null = null;
  let parentId: string | null = null;
  let promptText: string;
  if (sample) {
    // Ornek surum: ayni varyantin sablonundan
    const tpl = await prisma.studioImage.findFirst({
      where: { promptId, variant, sampleLabel: null, status: { not: "failed" }, driveFileId: { not: null }, background: { not: "none" } },
      orderBy: { createdAt: "desc" },
    });
    if (!tpl?.driveFileId) throw new StudioError("studio.err.noTemplate");
    input = await download(tpl.driveFileId, tpl.mimeType);
    parentId = tpl.id;
    promptText = sampleEditPrompt(sample, variant);
  } else {
    const parent = await prisma.studioImage.findFirst({
      where: { promptId, sampleLabel: null, status: { not: "failed" }, driveFileId: { not: null }, background: { not: "none" } },
      orderBy: { createdAt: "asc" },
    });
    if (parent?.driveFileId && parent.variant !== variant) {
      try {
        input = await download(parent.driveFileId, parent.mimeType);
        parentId = parent.id;
      } catch {
        input = null;
      }
    }
    promptText = input ? variantEditPrompt(variant, placeholders) : imagePrompt(p.prompt, variant, p.text, placeholders);
  }

  const cost = imageCost(s.imageModel, s.imageSize);
  const label = sample ? sampleLabel(sample) : null;
  try {
    const img = await generateImage({ model: s.imageModel, prompt: promptText, aspectRatio: s.aspectRatio, imageSize: s.imageSize, inputImage: input });
    const driveFileId = await storeImage(img.data, img.mimeType, `${p.title || p.keyword} - ${variant}${label ? ` - ${label}` : personal ? " - sablon" : ""}`);
    const row = await prisma.studioImage.create({
      data: { promptId, parentId, variant, model: s.imageModel, imageSize: s.imageSize, aspectRatio: s.aspectRatio, background: VARIANT_BG[variant].name, driveFileId, mimeType: img.mimeType, sizeBytes: img.data.byteLength, costUsd: cost, sampleLabel: label },
    });
    if (p.status === "new") await prisma.designPrompt.update({ where: { id: promptId }, data: { status: "generated" } });
    return (await listImagesByIds([row.id]))[0];
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "error";
    await prisma.studioImage.create({ data: { promptId, variant, model: s.imageModel, imageSize: s.imageSize, aspectRatio: s.aspectRatio, background: VARIANT_BG[variant].name, status: "failed", error: msg, sampleLabel: label } });
    throw err;
  }
}

async function listImagesByIds(ids: string[]): Promise<StudioImageDTO[]> {
  const all = await prisma.studioImage.findMany({ where: { id: { in: ids } }, include: { prompt: { select: { title: true, text: true } } } });
  return all.map((r) => ({
    id: r.id,
    promptId: r.promptId,
    promptTitle: r.prompt?.title ?? "",
    promptText: r.prompt?.text ?? "",
    variant: r.variant,
    model: r.model,
    imageSize: r.imageSize,
    background: r.background,
    status: r.status,
    error: r.error,
    costUsd: r.costUsd,
    hasFile: Boolean(r.driveFileId),
    exportedSkuId: r.exportedSkuId,
    sampleLabel: r.sampleLabel,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Gorsellerin Drive dosyalarini cope tasir ve kayitlari siler (kalici silme yok). */
export async function deleteImages(ids: string[]): Promise<number> {
  const rows = await prisma.studioImage.findMany({ where: { id: { in: ids } }, select: { id: true, driveFileId: true } });
  for (const r of rows) if (r.driveFileId) await trashFile(r.driveFileId).catch(() => undefined);
  return (await prisma.studioImage.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })).count;
}

export async function markExported(ids: string[], skuId: string): Promise<void> {
  await prisma.studioImage.updateMany({ where: { id: { in: ids } }, data: { status: "exported", exportedSkuId: skuId } });
}

/** Ham gorselin Drive kimligi (yalnizca kayitli gorseller; keyfi Drive kimligi kabul edilmez). */
export async function imageFile(id: string): Promise<{ driveFileId: string; mimeType: string } | null> {
  const r = await prisma.studioImage.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true } });
  return r?.driveFileId ? { driveFileId: r.driveFileId, mimeType: r.mimeType } : null;
}

/** Harici API ile arka plan kaldirma: sonuc yeni bir gorsel kaydidir (zemin: none, seffaf PNG). */
export async function removeBackgroundApi(id: string, provider: BgProvider): Promise<StudioImageDTO> {
  const r = await prisma.studioImage.findUnique({ where: { id } });
  if (!r?.driveFileId) throw new StudioError("studio.err.notFound");
  const f = await downloadFile(r.driveFileId, 40 * 1024 * 1024);
  const out = await removeBackgroundWith(provider, f.body, r.mimeType);
  const driveFileId = await storeImage(out.data, "image/png", `${r.variant} - ${provider} - seffaf`);
  const row = await prisma.studioImage.create({
    data: { promptId: r.promptId, parentId: r.id, variant: r.variant, model: provider, imageSize: r.imageSize, aspectRatio: r.aspectRatio, background: "none", driveFileId, mimeType: "image/png", sizeBytes: out.data.byteLength, costUsd: out.costUsd, sampleLabel: r.sampleLabel },
  });
  return (await listImagesByIds([row.id]))[0];
}
