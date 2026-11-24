// Etsy yorum ayristirma ve konu bayraklari: SAF modul. Alici kimligi (buyer_user_id) bilerek OKUNMAZ.
import type { EtsyShopReview } from "@/lib/etsy/types";

export type ParsedReview = {
  reviewKey: string;
  listingId: string;
  transactionId: string | null;
  rating: number;
  text: string;
  language: string | null;
  imageUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const tsToDate = (ts: unknown): Date | null => (typeof ts === "number" && Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : null);

export function parseReview(r: EtsyShopReview): ParsedReview | null {
  if (r.listing_id == null) return null;
  const rating = Math.round(Number(r.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  const createdTs = r.created_timestamp ?? r.create_timestamp;
  const createdAt = tsToDate(createdTs);
  if (!createdAt) return null;
  const transactionId = r.transaction_id == null ? null : String(r.transaction_id);
  const listingId = String(r.listing_id);
  return {
    // Etsy yorum kimligi vermez: islem + olusma zamani kararli birlesik anahtardir.
    reviewKey: transactionId ? `${transactionId}:${createdTs}` : `l${listingId}:${createdTs}`,
    listingId,
    transactionId,
    rating,
    text: (r.review ?? "").trim().slice(0, 4000),
    language: r.language ? String(r.language).slice(0, 10) : null,
    imageUrl: r.image_url_fullxfull ? String(r.image_url_fullxfull).slice(0, 500) : null,
    createdAt,
    updatedAt: tsToDate(r.updated_timestamp ?? r.update_timestamp) ?? createdAt,
  };
}

const DAY_S = 86_400;
export const REVIEW_OVERLAP_DAYS = 7;

/** Ilk senkron: tum yorumlar (min_created yok). Sonrakiler: en son yorum - 7 gun. */
export function reviewMinCreated(lastReviewAt: Date | null): number | undefined {
  return lastReviewAt ? Math.floor(lastReviewAt.getTime() / 1000) - REVIEW_OVERLAP_DAYS * DAY_S : undefined;
}

// --- Konu bayraklari (kural tabanli, EN anahtar kelimeler; yapay zeka yok) ---------------------------------------
export const REVIEW_TOPICS = ["fit", "quality", "shipping", "color"] as const;
export type ReviewTopic = (typeof REVIEW_TOPICS)[number];

const kw = (words: string[]) => new RegExp(`\\b(?:${words.join("|")})(?:s|es|d|ed|ing)?\\b`, "i");

const TOPIC_RULES: Record<ReviewTopic, RegExp> = {
  fit: kw(["small", "large", "size", "fit", "runs"]),
  quality: kw(["fade", "shrink", "shrunk", "crack", "peel", "thin"]),
  shipping: kw(["late", "shipping", "arrive", "arrived", "took"]),
  color: kw(["color", "colour"]),
};

export function reviewTopics(text: string | null | undefined): ReviewTopic[] {
  const s = text ?? "";
  if (!s) return [];
  return REVIEW_TOPICS.filter((t) => TOPIC_RULES[t].test(s));
}
