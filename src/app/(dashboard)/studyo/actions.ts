"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { StudioError, deleteSpec, saveSpec, type SpecInput } from "@/lib/studio/service";

export type StudioResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function fail(err: unknown): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  if (err instanceof StudioError) return { ok: false, error: t(err.key as TranslationKey, err.params) };
  return { ok: false, error: err instanceof Error && err.message ? err.message.slice(0, 300) : t("studio.err.invalid") };
}
async function invalid(): Promise<{ ok: false; error: string }> {
  const { t } = await getT();
  return { ok: false, error: t("studio.err.invalid") };
}
const refresh = () => revalidatePath("/studyo/setler");

const id64 = z.string().min(1).max(64);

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

