// Kisisellestirme sablonlari (sunucu): olusturma, kaydetme, kopyalama, yapay zeka yerlesim onerisi, kullanici fontlari.
// Yazilar duzenlenebilir katmandir; gorsel uretimi olmadan isim/yil degisir. Etsy'ye hicbir sey gonderilmez.
import "server-only";
import { prisma } from "@/lib/db";
import { downloadFile, uploadServerFile } from "@/lib/drive/client";
import { getConnectionInfo } from "@/lib/drive/connection";
import { ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { generateText, isGeminiConfigured } from "./gemini";
import { personalizationInstructions, placeholdersOf, VARIANTS, type SpecField, type SpecSample, type Variant } from "./prompt-core";
import { getStudioSettings, StudioError } from "./service";
import {
  DEFAULT_CANVAS,
  GOOGLE_FONTS,
  defaultLayout,
  layersFromSuggestion,
  sanitizeLayers,
  toTemplateFields,
  type ImageLayer,
  type Layer,
  type TemplateData,
  type TemplateField,
} from "./template-core";

export type TemplateDTO = TemplateData & { id: string; promptId: string | null; specId: string | null; instructions: string; updatedAt: string };
export type TemplateCard = { id: string; name: string; promptTitle: string; thumbImageId: string | null; fields: string[]; variants: Variant[]; updatedAt: string };

function parse<T>(raw: string, def: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return def;
  }
}

function parseFields(raw: string): TemplateField[] {
  const arr = parse<unknown[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((f) => ({
      placeholder: String(f.placeholder ?? "").toUpperCase().replace(/[^A-Z0-9 ]+/g, "").slice(0, 24),
      label: String(f.label ?? "").slice(0, 40),
      example: String(f.example ?? "").slice(0, 60),
      maxChars: Math.max(1, Math.min(256, Number(f.maxChars) || 20)),
      required: f.required !== false,
    }))
    .filter((f) => f.placeholder)
    .slice(0, 10);
}

function parseSamples(raw: string): SpecSample[] {
  const arr = parse<unknown[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x))
    .map((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, 80)])))
    .slice(0, 20);
}

function parseImages(raw: string): Partial<Record<Variant, string>> {
  const o = parse<Record<string, unknown>>(raw, {});
  const out: Partial<Record<Variant, string>> = {};
  for (const v of VARIANTS) if (typeof o[v] === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(o[v] as string)) out[v] = o[v] as string;
  return out;
}

type Row = { id: string; name: string; promptId: string | null; specId: string | null; width: number; height: number; images: string; layers: string; fields: string; samples: string; updatedAt: Date };

function toDTO(r: Row): TemplateDTO {
  const fields = parseFields(r.fields);
  return {
    id: r.id,
    name: r.name,
    promptId: r.promptId,
    specId: r.specId,
    width: r.width,
    height: r.height,
    images: parseImages(r.images),
    layers: sanitizeLayers(parse(r.layers, []), r),
    fields,
    samples: parseSamples(r.samples),
    instructions: personalizationInstructions(fields as SpecField[]),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listTemplates(): Promise<TemplateCard[]> {
  const rows = await prisma.designTemplate.findMany({ orderBy: { updatedAt: "desc" }, take: 300 });
  const promptIds = [...new Set(rows.map((r) => r.promptId).filter((x): x is string => !!x))];
  const prompts = promptIds.length ? await prisma.designPrompt.findMany({ where: { id: { in: promptIds } }, select: { id: true, title: true, keyword: true } }) : [];
  const pmap = new Map(prompts.map((p) => [p.id, p.title || p.keyword]));
  return rows.map((r) => {
    const images = parseImages(r.images);
    return {
      id: r.id,
      name: r.name,
      promptTitle: r.promptId ? (pmap.get(r.promptId) ?? "") : "",
      thumbImageId: images.dark ?? images.light ?? images.neutral ?? null,
      fields: parseFields(r.fields).map((f) => f.placeholder),
      variants: VARIANTS.filter((v) => images[v]),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export async function getTemplate(id: string): Promise<TemplateDTO | null> {
  const r = await prisma.designTemplate.findUnique({ where: { id } });
  return r ? toDTO(r) : null;
}

/** Prompt'un varyant gorselleri (her varyant icin en son basarili, zemini olan gorsel). */
async function promptImages(promptId: string): Promise<Partial<Record<Variant, string>>> {
  const rows = await prisma.studioImage.findMany({
    where: { promptId, status: { not: "failed" }, driveFileId: { not: null }, background: { not: "none" }, sampleLabel: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, variant: true },
  });
  const out: Partial<Record<Variant, string>> = {};
  for (const r of rows) if ((VARIANTS as readonly string[]).includes(r.variant) && !out[r.variant as Variant]) out[r.variant as Variant] = r.id;
  return out;
}

/** Prompt'tan yeni sablon: varyant gorselleri, setin alanlari ve ornekleri; yazilar yapay zeka onerisiyle (anahtar yoksa varsayilan yerlesim). */
export async function createTemplateFromPrompt(promptId: string): Promise<{ id: string; aiLayout: boolean }> {
  const p = await prisma.designPrompt.findUnique({ where: { id: promptId }, include: { spec: true } });
  if (!p) throw new StudioError("studio.err.notFound");
  const images = await promptImages(promptId);
  if (Object.keys(images).length === 0) throw new StudioError("studio.tpl.err.noImages");
  const specFields = p.spec ? parse<SpecField[]>(p.spec.fields, []) : [];
  const fields = specFields.length ? toTemplateFields(specFields, placeholdersOf(specFields)) : [{ placeholder: "NAME", label: "Name", example: "Emma", maxChars: 12, required: true }];
  const samples = p.spec ? parseSamples(p.spec.samples) : [];
  const layers = defaultLayout(fields, DEFAULT_CANVAS);
  const row = await prisma.designTemplate.create({
    data: {
      name: (p.title || p.keyword || "Şablon").slice(0, 80),
      promptId,
      specId: p.specId,
      images: JSON.stringify(images),
      layers: JSON.stringify(layers),
      fields: JSON.stringify(fields),
      samples: JSON.stringify(samples),
    },
  });
  let aiLayout = false;
  if (isGeminiConfigured()) {
    try {
      await suggestLayout(row.id);
      aiLayout = true;
    } catch {
      aiLayout = false;
    }
  }
  return { id: row.id, aiLayout };
}

export async function saveTemplate(id: string, data: TemplateData): Promise<void> {
  const width = Math.max(300, Math.min(10000, Math.round(data.width)));
  const height = Math.max(300, Math.min(10000, Math.round(data.height)));
  await prisma.designTemplate.update({
    where: { id },
    data: {
      name: data.name.trim().slice(0, 80) || "Şablon",
      width,
      height,
      images: JSON.stringify(parseImages(JSON.stringify(data.images))),
      layers: JSON.stringify(sanitizeLayers(data.layers, { width, height })),
      fields: JSON.stringify(parseFields(JSON.stringify(data.fields))),
      samples: JSON.stringify(parseSamples(JSON.stringify(data.samples))),
    },
  });
}

/** Sablonu kopyalar; `targetPromptId` verilirse yazi duzeni o prompt'un gorselleriyle yeni sablona tasinir. */
export async function duplicateTemplate(id: string, targetPromptId: string | null): Promise<string> {
  const src = await prisma.designTemplate.findUnique({ where: { id } });
  if (!src) throw new StudioError("studio.err.notFound");
  let images = src.images;
  let name = `${src.name} (kopya)`.slice(0, 80);
  let promptId = src.promptId;
  if (targetPromptId) {
    const p = await prisma.designPrompt.findUnique({ where: { id: targetPromptId }, select: { title: true, keyword: true } });
    if (!p) throw new StudioError("studio.err.notFound");
    const imgs = await promptImages(targetPromptId);
    if (Object.keys(imgs).length === 0) throw new StudioError("studio.tpl.err.noImages");
    images = JSON.stringify(imgs);
    name = (p.title || p.keyword || name).slice(0, 80);
    promptId = targetPromptId;
  }
  const row = await prisma.designTemplate.create({ data: { name, promptId, specId: src.specId, width: src.width, height: src.height, images, layers: src.layers, fields: src.fields, samples: src.samples } });
  return row.id;
}

export async function deleteTemplate(id: string): Promise<void> {
  await prisma.designTemplate.deleteMany({ where: { id } });
}

/** Prompt secimi icin: gorseli olan prompt'lar */
export async function promptsWithImages(): Promise<{ id: string; title: string; personal: boolean; variants: Variant[] }[]> {
  const rows = await prisma.designPrompt.findMany({
    where: { images: { some: { status: { not: "failed" }, driveFileId: { not: null } } } },
    orderBy: { updatedAt: "desc" },
    take: 300,
    select: { id: true, title: true, keyword: true, spec: { select: { kind: true } }, images: { where: { status: { not: "failed" }, background: { not: "none" } }, select: { variant: true } } },
  });
  return rows.map((r) => ({ id: r.id, title: r.title || r.keyword, personal: r.spec?.kind === "personal", variants: VARIANTS.filter((v) => r.images.some((i) => i.variant === v)) }));
}

// --- Yapay zeka yerlesim onerisi ----------------------------------------------------------------------------

const LAYOUT_SYSTEM = [
  "You are a typography designer for print-on-demand t-shirts.",
  "You get the artwork image and the personalization fields. Propose text layers that sit in the EMPTY areas of the artwork (or directly below it), never covering important artwork.",
  "Use the field tokens exactly as given, e.g. {NAME}. You may add very short fixed words around them (e.g. 'Est. {YEAR}').",
  "Choose fonts ONLY from the given list. Pick colors that match the artwork palette: 'dark' = ink for LIGHT shirts, 'light' = ink for DARK shirts, 'neutral' = works on both.",
  "Coordinates are fractions of the ARTWORK image: x 0..1 left to right (center of the text), y 0..1 top to bottom (center of the text); y may go up to 1.5 to place text below the artwork. 'size' is the font size as a fraction of the artwork width (0.04..0.25).",
  "'curve' is -100..100 (positive = text arches upward like a rainbow, 0 = straight). Use curve only when it suits the design (badges, circles).",
  'Answer ONLY with a JSON array: [{"text": "{NAME}", "fontFamily": "...", "fontWeight": "normal"|"bold", "uppercase": true|false, "size": 0.1, "x": 0.5, "y": 0.85, "curve": 0, "letterSpacing": 0, "outline": false, "colors": {"dark": "#hex", "light": "#hex", "neutral": "#hex"}}].',
].join("\n");

/** Gemini resme bakip yazi katmanlari onerir (metin modeli; maliyet ~$0). Var olan yazi katmanlarinin yerine gecer, resim katmani kalir. */
export async function suggestLayout(id: string): Promise<number> {
  const r = await prisma.designTemplate.findUnique({ where: { id } });
  if (!r) throw new StudioError("studio.err.notFound");
  const t = toDTO(r);
  const imageId = t.images.dark ?? t.images.light ?? t.images.neutral;
  const img = imageId ? await prisma.studioImage.findUnique({ where: { id: imageId }, select: { driveFileId: true, mimeType: true, aspectRatio: true } }) : null;
  if (!img?.driveFileId) throw new StudioError("studio.tpl.err.noImages");
  const file = await downloadFile(img.driveFileId, 40 * 1024 * 1024);
  const fonts = await prisma.customFont.findMany({ select: { family: true } });
  const fontList = [...GOOGLE_FONTS, ...fonts.map((f) => f.family)];
  const settings = await getStudioSettings();
  const user = [
    `Fields: ${t.fields.map((f) => `{${f.placeholder}} = ${f.label} (max ${f.maxChars} chars, e.g. "${f.example}")`).join("; ")}.`,
    `Fonts: ${fontList.join(", ")}.`,
    `Design name: ${t.name}.`,
  ].join("\n");
  const raw = await generateText({ model: settings.textModel, system: LAYOUT_SYSTEM, user, json: true, temperature: 0.6, images: [{ data: file.body, mimeType: img.mimeType || file.contentType }] });

  // Resim kutusu (tuvalde): oneriler resme oransal; tuvale cevrilir
  const image = t.layers.find((l): l is ImageLayer => l.kind === "image") ?? (defaultLayout([], t)[0] as ImageLayer);
  const [aw, ah] = (img.aspectRatio || "1:1").split(":").map(Number);
  const imgW = image.width;
  const imgH = imgW * ((ah || 1) / (aw || 1));
  const texts = layersFromSuggestion(raw, t.fields, { width: imgW, height: imgH }, fonts.map((f) => f.family)).map((l) => ({
    ...l,
    left: image.left - imgW / 2 + l.left,
    top: image.top - imgH / 2 + l.top,
    width: Math.round(imgW * 0.9),
  }));
  if (texts.length === 0) throw new StudioError("studio.tpl.err.noLayout");
  const layers: Layer[] = [image, ...texts];
  await prisma.designTemplate.update({ where: { id }, data: { layers: JSON.stringify(sanitizeLayers(layers, t)) } });
  return texts.length;
}

// --- Kullanici fontlari -------------------------------------------------------------------------------------

export const FONT_MIME: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
const MAX_FONT_BYTES = 3 * 1024 * 1024;

export async function listFonts(): Promise<{ id: string; family: string }[]> {
  return prisma.customFont.findMany({ orderBy: { family: "asc" }, select: { id: true, family: true } });
}

export async function uploadFont(family: string, fileName: string, data: Buffer): Promise<{ id: string; family: string }> {
  const fam = family.trim().replace(/[^\p{L}\p{N} _-]+/gu, "").replace(/\s+/g, " ").slice(0, 60);
  if (!fam) throw new StudioError("studio.tpl.err.fontName");
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const mime = FONT_MIME[ext];
  if (!mime) throw new StudioError("studio.tpl.err.fontType");
  if (data.byteLength === 0 || data.byteLength > MAX_FONT_BYTES) throw new StudioError("studio.tpl.err.fontSize");
  if ((GOOGLE_FONTS as readonly string[]).includes(fam) || (await prisma.customFont.findUnique({ where: { family: fam } }))) throw new StudioError("studio.err.nameTaken", { name: fam });
  if (!(await getConnectionInfo())) throw new StudioError("studio.err.drive");
  const folder = await ensureFeatureFolder("studio");
  const { id: driveFileId } = await uploadServerFile({ name: `font - ${fam}.${ext}`, parentId: folder, mimeType: mime, data });
  const row = await prisma.customFont.create({ data: { family: fam, fileName: fileName.slice(0, 120), driveFileId, mimeType: mime, sizeBytes: data.byteLength } });
  return { id: row.id, family: row.family };
}

export async function deleteFont(id: string): Promise<void> {
  await prisma.customFont.deleteMany({ where: { id } });
}

export async function fontFile(id: string): Promise<{ driveFileId: string; mimeType: string } | null> {
  return prisma.customFont.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true } });
}
