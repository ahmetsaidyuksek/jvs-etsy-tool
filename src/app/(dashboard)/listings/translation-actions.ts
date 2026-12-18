"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isEtsySupportedLanguage, isTranslationLanguage, supportedTargets } from "@/lib/translations/languages";
import { deleteListingTranslation, regenerateListingTranslations, saveManualTranslation } from "@/lib/translations/service";

// Ilan cevirileri: YALNIZCA yerel veritabani. Etsy'ye gonderim, ilan gonderilirken push adiminda yapilir
// (uygulama ilani + sahiplik kilidi). Mağazadan içe aktarılan ilanlara hiçbir çeviri yazılmaz.

export type TranslationResult = { ok: true; message?: string } | { ok: false; error: string };

const idSchema = z.string().min(1).max(64);
const inputSchema = z.object({
  title: z.string().max(400),
  description: z.string().max(20000),
  tags: z.array(z.string().max(60)).max(30),
});

const fail = (error: string): TranslationResult => ({ ok: false, error });

async function assertAppListing(listingId: string): Promise<string | null> {
  const row = await prisma.listing.findUnique({ where: { id: listingId }, select: { origin: true } });
  if (!row) return "Listing not found.";
  if (row.origin === "imported") return "You cannot add translations to a listing imported from the shop.";
  return null;
}

export async function saveListingTranslationAction(listingId: string, language: string, input: unknown): Promise<TranslationResult> {
  await requireSession();
  const id = idSchema.safeParse(listingId);
  const data = inputSchema.safeParse(input);
  if (!id.success || !data.success || !isTranslationLanguage(language)) return fail("Invalid request.");
  if (!isEtsySupportedLanguage(language)) return fail("Etsy does not support this language.");
  const blocked = await assertAppListing(id.data);
  if (blocked) return fail(blocked);
  const res = await saveManualTranslation(id.data, language, data.data);
  if (res.errors.length) return fail(res.errors.join(" "));
  revalidatePath(`/listings/${id.data}`);
  return { ok: true };
}

export async function regenerateListingTranslationAction(listingId: string, language: string): Promise<TranslationResult> {
  await requireSession();
  const id = idSchema.safeParse(listingId);
  if (!id.success || !isTranslationLanguage(language)) return fail("Invalid request.");
  if (!isEtsySupportedLanguage(language)) return fail("Etsy does not support this language.");
  const blocked = await assertAppListing(id.data);
  if (blocked) return fail(blocked);
  const written = await regenerateListingTranslations(id.data, { languages: [language], overwriteManual: true });
  if (written.length === 0) return fail("No profile template is available for this language.");
  revalidatePath(`/listings/${id.data}`);
  return { ok: true };
}

export async function deleteListingTranslationAction(listingId: string, language: string): Promise<TranslationResult> {
  await requireSession();
  const id = idSchema.safeParse(listingId);
  if (!id.success || !isTranslationLanguage(language)) return fail("Invalid request.");
  const blocked = await assertAppListing(id.data);
  if (blocked) return fail(blocked);
  await deleteListingTranslation(id.data, language);
  revalidatePath(`/listings/${id.data}`);
  return { ok: true };
}

export type BulkTranslationResult = { ok: true; generated: number; skipped: number } | { ok: false; error: string };

const MAX_BULK = 500;

/** Secili uygulama ilanlari icin profil sablonlarindan cevirileri olusturur (elle yazilanlar korunur). Etsy'ye gonderilmez. */
export async function regenerateTranslationsBulkAction(ids: string[]): Promise<BulkTranslationResult> {
  await requireSession();
  const parsed = z.array(idSchema).min(1).max(MAX_BULK).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  let generated = 0;
  let skipped = 0;
  for (const id of parsed.data) {
    try {
      const written = await regenerateListingTranslations(id, { languages: supportedTargets() });
      if (written.length > 0) generated++;
      else skipped++;
    } catch {
      skipped++;
    }
  }
  revalidatePath("/listings");
  return { ok: true, generated, skipped };
}
