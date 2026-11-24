// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/reviews/reviews.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { EtsyShopReview } from "@/lib/etsy/types";
import { buildListingIndex, type ListingRef } from "@/lib/sales/match";
import { LOW_RATING_MAX, linkReview, reviewBreakdown, reviewStats, type ReviewLink, type TxLite } from "./aggregate";
import { parseReview, reviewMinCreated, reviewTopics } from "./parse";

const sample: EtsyShopReview = {
  shop_id: 1,
  listing_id: 111,
  transaction_id: 9001,
  buyer_user_id: 77,
  rating: 4,
  review: "Love it but runs small and the color faded.",
  language: "en",
  image_url_fullxfull: "https://i.etsystatic.com/x.jpg",
  create_timestamp: 1_790_000_000,
  created_timestamp: 1_790_000_000,
  update_timestamp: 1_790_000_500,
  updated_timestamp: 1_790_000_500,
};

describe("parseReview", () => {
  test("alanlar okunur, alici kimligi tasinmaz, anahtar islem+zaman", () => {
    const p = parseReview(sample)!;
    assert.equal(p.reviewKey, "9001:1790000000");
    assert.equal(p.listingId, "111");
    assert.equal(p.transactionId, "9001");
    assert.equal(p.rating, 4);
    assert.equal(p.language, "en");
    assert.equal(p.imageUrl, "https://i.etsystatic.com/x.jpg");
    assert.equal(p.createdAt.getTime(), 1_790_000_000_000);
    assert.equal(p.updatedAt.getTime(), 1_790_000_500_000);
    assert.equal("buyerUserId" in p, false);
    assert.equal(JSON.stringify(p).includes("77"), false);
  });

  test("islem yok -> ilan tabanli anahtar; yorum metni ve gorsel null; gecersiz puan -> null", () => {
    const p = parseReview({ ...sample, transaction_id: null, review: null, image_url_fullxfull: null })!;
    assert.equal(p.reviewKey, "l111:1790000000");
    assert.equal(p.text, "");
    assert.equal(p.imageUrl, null);
    assert.equal(p.transactionId, null);
    assert.equal(parseReview({ ...sample, rating: 0 }), null);
    assert.equal(parseReview({ ...sample, rating: 6 }), null);
    assert.equal(parseReview({ ...sample, created_timestamp: undefined, create_timestamp: undefined }), null);
  });

  test("reviewMinCreated: ilk senkron min yok; sonra son yorum - 7 gun", () => {
    assert.equal(reviewMinCreated(null), undefined);
    const last = new Date("2026-11-10T00:00:00Z");
    assert.equal(reviewMinCreated(last), Math.floor(last.getTime() / 1000) - 7 * 86_400);
  });
});

describe("reviewTopics", () => {
  test("anahtar kelimelerle konu bayraklari", () => {
    assert.deepEqual(reviewTopics("Runs small, size M is tight"), ["fit"]);
    assert.deepEqual(reviewTopics("The print faded and the shirt shrunk after one wash"), ["quality"]);
    assert.deepEqual(reviewTopics("It arrived late, shipping took forever"), ["shipping"]);
    assert.deepEqual(reviewTopics("Wrong colour"), ["color"]);
    assert.deepEqual(reviewTopics("Great fit but color is off and it started to peel"), ["fit", "quality", "color"]);
  });
  test("buyuk/kucuk harf fark etmez; tam kelime: chocolate/sizzle bayrak vermez; bos metin bos", () => {
    assert.deepEqual(reviewTopics("COLOR"), ["color"]);
    assert.deepEqual(reviewTopics("chocolate sizzle thinking"), []);
    assert.deepEqual(reviewTopics(""), []);
    assert.deepEqual(reviewTopics(null), []);
  });
});

describe("reviewStats ve kirilimlar", () => {
  test("ortalama ve dagilim", () => {
    const s = reviewStats([5, 5, 4, 1, 3]);
    assert.equal(s.count, 5);
    assert.equal(s.average, 3.6);
    assert.deepEqual(s.distribution, [1, 0, 1, 1, 2]);
    assert.deepEqual(reviewStats([]), { count: 0, average: null, distribution: [0, 0, 0, 0, 0] });
    assert.equal(reviewStats([7, 0, 5]).count, 1);
  });

  const link = (profileName: string | null, skuCode: string | null, color: string | null): ReviewLink => ({ listingId: null, listingTitle: null, skuCode, profileName, sectionName: null, color, size: null, by: null });
  const items = [
    { rating: 5, link: link("Comfort Colors", "HAL-0001", "Black") },
    { rating: 3, link: link("Comfort Colors", "HAL-0001", "White") },
    { rating: 2, link: link("Gildan", "HAL-0002", "Black") },
    { rating: 4, link: link(null, null, null) },
  ];

  test("profil / SKU / renk kirilimi: adet, ortalama, bilinmeyen", () => {
    const p = reviewBreakdown(items, "profile");
    assert.deepEqual(p[0], { key: "Comfort Colors", count: 2, average: 4 });
    assert.deepEqual(p.find((r) => r.key === "Gildan"), { key: "Gildan", count: 1, average: 2 });
    assert.equal(p.find((r) => r.key === "—")?.count, 1);
    const c = reviewBreakdown(items, "color");
    assert.deepEqual(c[0], { key: "Black", count: 2, average: 3.5 });
    assert.equal(reviewBreakdown(items, "sku")[0].key, "HAL-0001");
  });

  test("LOW_RATING_MAX 3", () => assert.equal(LOW_RATING_MAX, 3));
});

describe("linkReview", () => {
  const listing: ListingRef = {
    id: "L1",
    etsyListingId: "111",
    sku: "HAL-0001-CCT",
    skuCode: "HAL-0001",
    title: "Pumpkin tee",
    state: "active",
    sectionName: "Halloween",
    profileId: "P1",
    profileName: "Comfort Colors",
    startedAt: new Date("2026-01-01T00:00:00Z"),
  };
  const index = buildListingIndex([listing], [{ code: "HAL", name: "Halloween" }]);
  const tx: TxLite = { etsyListingId: "111", sku: "HAL-0001-CCT", color: "Black", size: "M" };

  test("islem uzerinden: ilan, SKU, profil, renk, beden", () => {
    const l = linkReview({ listingId: "111", transactionId: "9001" }, new Map([["9001", tx]]), index);
    assert.equal(l.by, "transaction");
    assert.equal(l.listingId, "L1");
    assert.equal(l.skuCode, "HAL-0001");
    assert.equal(l.profileName, "Comfort Colors");
    assert.equal(l.color, "Black");
    assert.equal(l.size, "M");
  });

  test("islem yoksa ilan uzerinden (renk bilinmez); hic eslesmezse by null", () => {
    const viaListing = linkReview({ listingId: "111", transactionId: "404" }, new Map(), index);
    assert.equal(viaListing.by, "listing");
    assert.equal(viaListing.profileName, "Comfort Colors");
    assert.equal(viaListing.color, null);
    const none = linkReview({ listingId: "999", transactionId: null }, new Map(), index);
    assert.equal(none.by, null);
    assert.equal(none.listingId, null);
  });
});
