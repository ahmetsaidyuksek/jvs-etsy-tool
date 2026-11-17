"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { listingInputSchema, type ListingInput } from "@/lib/listing-types";
import {
  deleteListings,
  duplicateListing,
  updateListing,
} from "@/lib/repositories/listings";
import { deleteListingOnEtsy, pushListingToEtsy } from "@/lib/sync/listings";

export type SaveResult =
  | { ok: true; id: string; pushed: boolean; pushError?: string }
  | { ok: false; error: string };

export type DuplicateResult = { ok: true; id: string } | { ok: false; error: string };
export type SimpleResult = { ok: true } | { ok: false; error: string };

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

function parseListing(input: unknown): { ok: true; data: ListingInput } | { ok: false; error: string } {
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değerler" };
  }
  return { ok: true, data: parsed.data };
}

/** Etsy gonderimi basarisiz olsa bile yerel kayit korunur; hata mesaji dondurulur. */
async function tryPush(id: string): Promise<string | undefined> {
  try {
    await pushListingToEtsy(id);
    return undefined;
  } catch (err) {
    return messageOf(err, "Etsy'ye gönderilemedi.");
  }
}

export async function updateListingAction(
  id: string,
  input: ListingInput,
  opts: { push: boolean },
): Promise<SaveResult> {
  await requireSession();
  const parsed = parseListing(input);
  if (!parsed.ok) return parsed;
  try {
    const updated = await updateListing(id, parsed.data);
    if (!updated) return { ok: false, error: "İlan bulunamadı." };
    const pushError = opts.push ? await tryPush(id) : undefined;
    revalidatePath("/listings");
    revalidatePath(`/listings/${id}`);
    return { ok: true, id, pushed: opts.push && !pushError, pushError };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İlan kaydedilemedi.") };
  }
}

export async function duplicateListingAction(id: string): Promise<DuplicateResult> {
  await requireSession();
  try {
    const copy = await duplicateListing(id);
    if (!copy) return { ok: false, error: "İlan bulunamadı." };
    revalidatePath("/listings");
    return { ok: true, id: copy.id };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İlan kopyalanamadı.") };
  }
}

/** alsoEtsy true ise once Etsy'den silinir; Etsy silmesi basarisizsa yerel kayit silinmez. */
export async function deleteListingAction(id: string, opts: { alsoEtsy: boolean }): Promise<SimpleResult> {
  await requireSession();
  try {
    if (opts.alsoEtsy) {
      try {
        await deleteListingOnEtsy(id);
      } catch (err) {
        return { ok: false, error: `Etsy'den silinemedi: ${messageOf(err, "bilinmeyen hata")}. Yerel kayıt silinmedi.` };
      }
    }
    const count = await deleteListings([id]);
    revalidatePath("/listings");
    if (count === 0) return { ok: false, error: "İlan bulunamadı." };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İlan silinemedi.") };
  }
}

export async function pushListingAction(id: string): Promise<SimpleResult> {
  await requireSession();
  try {
    await pushListingToEtsy(id);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Etsy'ye gönderilemedi.") };
  } finally {
    revalidatePath("/listings");
    revalidatePath(`/listings/${id}`);
  }
}
