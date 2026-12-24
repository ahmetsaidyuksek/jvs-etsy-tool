"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isEtsySupportedLanguage, isTranslationLanguage } from "@/lib/translations/languages";
import { saveProfileTemplate } from "@/lib/translations/service";

export type ProfileTranslationResult = { ok: true } | { ok: false; error: string };

const schema = z.object({
  title: z.string().max(400),
  description: z.string().max(13000),
  tags: z.array(z.string().trim().min(1).max(20)).max(13),
});

/** Profilin dil sablonunu kaydeder (bos kaydedilirse siler). Yerel; Etsy'ye hicbir sey gonderilmez. */
export async function saveProfileTranslationAction(profileId: string, language: string, input: unknown): Promise<ProfileTranslationResult> {
  await requireOwnerWorkspaceSession();
  const id = z.string().min(1).max(64).safeParse(profileId);
  const data = schema.safeParse(input);
  if (!id.success || !isTranslationLanguage(language)) return { ok: false, error: "Invalid request." };
  if (!isEtsySupportedLanguage(language)) return { ok: false, error: "Etsy does not support this language." };
  if (!data.success) return { ok: false, error: data.error.issues[0]?.message ?? "Invalid values" };
  if (!(await prisma.listingProfile.findUnique({ where: { id: id.data }, select: { id: true } }))) return { ok: false, error: "Profile not found." };
  await saveProfileTemplate(id.data, language, data.data);
  revalidatePath(`/profiles/${id.data}`);
  return { ok: true };
}
