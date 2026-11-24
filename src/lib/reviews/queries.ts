import "server-only";
import { prisma } from "@/lib/db";
import { loadSalesRefs } from "@/lib/sales/data";
import { LOW_RATING_MAX, LOW_REVIEW_DAYS, linkReview, type ReviewLink, type TxLite } from "./aggregate";
import { reviewTopics, type ReviewTopic } from "./parse";

const DAY_MS = 86_400_000;

export type ReviewView = {
  id: string;
  rating: number;
  text: string;
  language: string | null;
  imageUrl: string | null;
  createdAt: Date;
  seenAt: Date | null;
  topics: ReviewTopic[];
  link: ReviewLink;
};

export type ReviewMeta = { count: number; lastSyncAt: Date | null };

export async function loadReviewMeta(): Promise<ReviewMeta> {
  const [count, synced] = await Promise.all([prisma.etsyReview.count(), prisma.etsyReview.findFirst({ orderBy: { syncedAt: "desc" }, select: { syncedAt: true } })]);
  return { count, lastSyncAt: synced?.syncedAt ?? null };
}

/** Donemdeki (sinirsiz = null) tum yorumlar, ilan/SKU/profil/renk baglantili ve konu bayrakli; yeniden eskiye. */
export async function loadReviews(sinceMs: number | null): Promise<ReviewView[]> {
  const rows = await prisma.etsyReview.findMany({ where: sinceMs === null ? undefined : { createdAt: { gte: new Date(sinceMs) } }, orderBy: { createdAt: "desc" } });
  if (rows.length === 0) return [];
  const txIds = [...new Set(rows.map((r) => r.transactionId).filter((x): x is string => !!x))];
  const [refs, txs] = await Promise.all([
    loadSalesRefs(),
    prisma.etsyTransaction.findMany({ where: { transactionId: { in: txIds } }, select: { transactionId: true, etsyListingId: true, sku: true, color: true, size: true } }),
  ]);
  const txById = new Map<string, TxLite>(txs.map((t) => [t.transactionId, t]));
  return rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    text: r.text,
    language: r.language,
    imageUrl: r.imageUrl,
    createdAt: r.createdAt,
    seenAt: r.seenAt,
    topics: reviewTopics(r.text),
    link: linkReview(r, txById, refs.index),
  }));
}

/** Gelen kutusu: son 30 gunde <=3 yildizli ve henuz "gordum" isaretlenmemis yorum sayisi. */
export async function countLowUnseenReviews(now = new Date()): Promise<number> {
  return prisma.etsyReview.count({ where: { rating: { lte: LOW_RATING_MAX }, seenAt: null, createdAt: { gte: new Date(now.getTime() - LOW_REVIEW_DAYS * DAY_MS) } } });
}

export async function markReviewsSeen(ids: string[] | "all-low"): Promise<number> {
  const where = ids === "all-low" ? { seenAt: null, rating: { lte: LOW_RATING_MAX } } : { id: { in: ids }, seenAt: null };
  return (await prisma.etsyReview.updateMany({ where, data: { seenAt: new Date() } })).count;
}
