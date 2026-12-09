// Tasarim studyosu (sunucu): set / kisisellestirme tanimlari. Etsy'ye hicbir sey gonderilmez.
import "server-only";
import { prisma } from "@/lib/db";
import { personalizationInstructions, placeholdersOf, type SpecLite, type SpecSample } from "./spec-core";

export class StudioError extends Error {
  constructor(
    readonly key: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "StudioError";
  }
}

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

