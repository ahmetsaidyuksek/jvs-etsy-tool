import "server-only";
import { logActivity } from "@/lib/activity/log";
import { prisma } from "@/lib/db";
import { EtsyApiError, EtsyNotConnectedError, getEtsy, type EtsyApi } from "@/lib/etsy";
import { getSetting, setSetting } from "@/lib/settings";
import { parseReview, reviewMinCreated } from "./parse";

// SALT-OKUNUR: yalnizca GET shops/{id}/reviews okunur (istemci getShopReviews). Yerel `seenAt` ASLA ezilmez.

const PAGE_LIMIT = 100;
const MAX_PAGES = 100;
export const REVIEWS_FULL_KEY = "reviews_full_sync_done";

export type ReviewSyncResult = { read: number; newReviews: number; full: boolean; truncated: boolean };

/** Ilk tam senkron tamamlanana dek her seferinde tum yorumlar okunur; sonra yalnizca `min_created` ile artimli. */
export async function syncReviews(opts: { api?: EtsyApi; budgetMs?: number } = {}): Promise<ReviewSyncResult> {
  const deadline = Date.now() + (opts.budgetMs ?? 45_000);
  try {
    const api = opts.api ?? (await getEtsy());
    const fullDone = (await getSetting(REVIEWS_FULL_KEY)) === "1";
    const last = fullDone ? await prisma.etsyReview.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }) : null;
    const minCreated = fullDone ? reviewMinCreated(last?.createdAt ?? null) : undefined;
    let read = 0;
    let newReviews = 0;
    let truncated = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      if (Date.now() > deadline) {
        truncated = true;
        break;
      }
      const offset = page * PAGE_LIMIT;
      const res = await api.getShopReviews({ minCreated, limit: PAGE_LIMIT, offset });
      for (const raw of res.results) {
        const p = parseReview(raw);
        if (!p) continue;
        read++;
        const existing = await prisma.etsyReview.findUnique({ where: { reviewKey: p.reviewKey }, select: { id: true } });
        if (!existing) newReviews++;
        // update'te seenAt yok: yerel "gordum" isareti korunur.
        await prisma.etsyReview.upsert({ where: { reviewKey: p.reviewKey }, create: p, update: { ...p, syncedAt: new Date() } });
      }
      if (res.results.length < PAGE_LIMIT || offset + PAGE_LIMIT >= res.count) break;
    }
    const full = minCreated === undefined;
    if (full && !truncated) await setSetting(REVIEWS_FULL_KEY, "1");
    await logActivity({
      action: "sync.reviews",
      entityType: "reviews",
      label: `Yorumlar senkronlandı: ${newReviews} yeni yorum (${read} okundu)`,
      details: { read, newReviews, full, truncated },
    });
    return { read, newReviews, full, truncated };
  } catch (err) {
    if (!(err instanceof EtsyNotConnectedError)) {
      await logActivity({
        action: "sync.reviews",
        entityType: "reviews",
        label: "Yorumlar senkronlanamadı",
        details: { error: err instanceof EtsyApiError ? `${err.status}: ${err.message}` : err instanceof Error ? err.name : "hata" },
        level: "error",
      });
    }
    throw err;
  }
}
