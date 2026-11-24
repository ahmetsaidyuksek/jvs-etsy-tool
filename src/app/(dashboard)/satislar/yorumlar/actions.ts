"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { markReviewsSeen } from "@/lib/reviews/queries";
import { syncReviews } from "@/lib/reviews/sync";
import { serverError, tr } from "@/lib/i18n/server-errors";

export type ReviewActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** "Yorumları senkron et": Etsy'den YALNIZCA okur (GET reviews), yerel tabloya yazar. */
export async function syncReviewsAction(): Promise<ReviewActionResult<{ read: number; added: number; truncated: boolean }>> {
  await requireSession();
  try {
    const r = await syncReviews({ budgetMs: 45_000 });
    revalidatePath("/satislar", "layout");
    revalidatePath("/");
    return { ok: true, data: { read: r.read, added: r.newReviews, truncated: r.truncated } };
  } catch (err) {
    if (err instanceof EtsyNotConnectedError) return { ok: false, error: await serverError(err, "srv.etsyNotConnected") };
    if (err instanceof EtsyApiError) return { ok: false, error: (await tr("reviews.etsyError", { status: err.status, message: err.message })).slice(0, 300) };
    return { ok: false, error: await tr("reviews.syncFailed") };
  }
}

const seenSchema = z.union([z.literal("all-low"), z.array(z.string().min(1).max(40)).min(1).max(500)]);

/** Yerel "gordum" isareti (seenAt). Etsy'ye hicbir sey gonderilmez. */
export async function markReviewsSeenAction(input: z.input<typeof seenSchema>): Promise<ReviewActionResult<{ count: number }>> {
  await requireSession();
  const parsed = seenSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: await tr("srv.invalidRequest") };
  try {
    const count = await markReviewsSeen(parsed.data);
    revalidatePath("/satislar/yorumlar");
    revalidatePath("/");
    return { ok: true, data: { count } };
  } catch {
    return { ok: false, error: await tr("reviews.seenFailed") };
  }
}
