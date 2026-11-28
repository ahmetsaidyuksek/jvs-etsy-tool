// Nis analizi: Etsy acik arama orneginden rekabet, talep, fiyat, tazelik, magaza yogunlugu ve etiket metrikleri. SAF modul.
// Etsy satis adedi vermez; talep icin favori sayisi (num_favorers) ve varsa goruntulenme kullanilir. Puan sezgiseldir, yon gosterir.
import type { EtsyActiveListing } from "@/lib/etsy/types";
import { APPAREL_RE, normalizeKeyword } from "./keyword";

export type NicheListing = {
  id: number;
  title: string;
  tags: string[];
  /** USD; bilinmiyorsa null */
  price: number | null;
  favorites: number;
  views: number | null;
  /** Unix saniye */
  createdTs: number | null;
  shopId: number | null;
  url: string;
  personalizable: boolean;
};

/** Etsy fiyatini USD birimine cevirir (converted_price varsa o; yoksa yalnizca USD fiyatlar). */
export function toUsd(l: Pick<EtsyActiveListing, "price" | "converted_price">): number | null {
  const p = l.converted_price && l.converted_price.currency_code === "USD" ? l.converted_price : l.price && l.price.currency_code === "USD" ? l.price : null;
  if (!p || !p.divisor) return null;
  return Math.round((p.amount / p.divisor) * 100) / 100;
}

export function toNicheListing(l: EtsyActiveListing): NicheListing {
  return {
    id: l.listing_id,
    title: l.title ?? "",
    tags: (l.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
    price: toUsd(l),
    favorites: l.num_favorers ?? 0,
    views: typeof l.views === "number" ? l.views : null,
    createdTs: l.original_creation_timestamp ?? l.creation_timestamp ?? null,
    shopId: l.shop_id ?? null,
    url: l.url ?? `https://www.etsy.com/listing/${l.listing_id}`,
    personalizable: Boolean(l.is_personalizable),
  };
}

/** Siralanmis dizide yuzdelik (dogrusal ara deger). */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const median = (xs: readonly number[]) => quantile([...xs].sort((a, b) => a - b), 0.5);

/** Etsy arama sayfasinda ~48 ilan gorunur; ilk iki sayfanin karsiligi */
export const FRONT_PAGE = 48;

export type TagStat = { tag: string; count: number; share: number; inKeyword: boolean };
export type TermStat = { term: string; count: number };

export type NicheMetrics = {
  keyword: string;
  total: number;
  sampleSize: number;
  price: { min: number; p25: number; median: number; p75: number; max: number; mean: number; count: number } | null;
  favorites: { frontMedian: number; frontMean: number; frontP75: number; sampleMedian: number; frontSum: number; withAnyShare: number };
  views: { frontMedianPerDay: number } | null;
  age: { frontMedianDays: number | null; frontNew180Share: number; sampleNew30Share: number; sampleNew90Share: number };
  /** En yeni ilanlar orneginden: gunde eklenen tahmini yeni ilan; hesaplanamazsa null */
  newPerDay: number | null;
  shops: { frontUnique: number; frontTopShare: number; top: { shopId: number; count: number }[] };
  apparelShare: number;
  personalizableShare: number;
  /** 180 gunden yeni ve on sayfada favorisi on sayfa 75. yuzdeligin uzerinde olan ilanlar */
  freshWinners: number;
  tags: TagStat[];
  titleTerms: TermStat[];
};

const DAY = 86_400;

function ageDays(l: NicheListing, nowTs: number): number | null {
  return l.createdTs ? Math.max(0, (nowTs - l.createdTs) / DAY) : null;
}

const TITLE_STOP = new Set(["shirt", "shirts", "tee", "t", "tshirt", "sweatshirt", "gift", "gifts", "for", "and", "the", "a", "of", "to", "with", "unisex", "comfort", "colors", "colours", "crewneck", "womens", "mens", "women", "men", "in", "on", "my", "is"]);

/** Basliklardan iki sozcuklu ifadeler (dolgu sozcukleri haric) ve sikliklari. */
export function titleBigrams(titles: readonly string[], limit = 15): TermStat[] {
  const counts = new Map<string, number>();
  for (const t of titles) {
    const words = normalizeKeyword(t).split(" ").filter((w) => w.length > 1 && !TITLE_STOP.has(w) && !/^\d+$/.test(w));
    const seen = new Set<string>();
    for (let i = 0; i + 1 < words.length; i++) {
      const term = `${words[i]} ${words[i + 1]}`;
      if (seen.has(term)) continue;
      seen.add(term);
      counts.set(term, (counts.get(term) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }));
}

/** Etiket sikligi (ilan basina bir kez); arama sozcuklerinin tamamindan olusan etiketler isaretlenir. */
export function tagStats(listings: readonly NicheListing[], keyword: string, limit = 40): TagStat[] {
  const kw = new Set(normalizeKeyword(keyword).split(" "));
  const counts = new Map<string, number>();
  for (const l of listings) for (const t of new Set(l.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const n = Math.max(1, listings.length);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag, count]) => ({ tag, count, share: round(count / n), inKeyword: normalizeKeyword(tag).split(" ").every((w) => kw.has(w)) }));
}

/**
 * sample: "score" (alaka) siralamasiyla ilk ilanlar (alicinin ilk gordukleri);
 * newest: "created" azalan ilk ilanlar (yeni ilan hizi icin; bos olabilir).
 */
export function analyzeNiche(input: { keyword: string; total: number; sample: readonly NicheListing[]; newest: readonly NicheListing[]; now: Date }): NicheMetrics {
  const nowTs = Math.floor(input.now.getTime() / 1000);
  const sample = input.sample;
  const front = sample.slice(0, FRONT_PAGE);

  const prices = sample.map((l) => l.price).filter((p): p is number => p !== null && p > 0).sort((a, b) => a - b);
  const price = prices.length
    ? {
        min: prices[0],
        p25: round(quantile(prices, 0.25)),
        median: round(quantile(prices, 0.5)),
        p75: round(quantile(prices, 0.75)),
        max: prices[prices.length - 1],
        mean: round(prices.reduce((a, b) => a + b, 0) / prices.length),
        count: prices.length,
      }
    : null;

  const frontFavs = front.map((l) => l.favorites).sort((a, b) => a - b);
  const favorites = {
    frontMedian: round(quantile(frontFavs, 0.5), 1),
    frontMean: frontFavs.length ? round(frontFavs.reduce((a, b) => a + b, 0) / frontFavs.length, 1) : 0,
    frontP75: round(quantile(frontFavs, 0.75), 1),
    sampleMedian: round(median(sample.map((l) => l.favorites)), 1),
    frontSum: frontFavs.reduce((a, b) => a + b, 0),
    withAnyShare: sample.length ? round(sample.filter((l) => l.favorites > 0).length / sample.length) : 0,
  };

  const perDay = front
    .map((l) => {
      const d = ageDays(l, nowTs);
      return l.views !== null && d !== null ? l.views / Math.max(1, d) : null;
    })
    .filter((v): v is number => v !== null);
  const views = perDay.length >= Math.min(10, front.length) && perDay.length > 0 ? { frontMedianPerDay: round(median(perDay), 1) } : null;

  const frontAges = front.map((l) => ageDays(l, nowTs)).filter((d): d is number => d !== null);
  const sampleAges = sample.map((l) => ageDays(l, nowTs)).filter((d): d is number => d !== null);
  const age = {
    frontMedianDays: frontAges.length ? Math.round(median(frontAges)) : null,
    frontNew180Share: frontAges.length ? round(frontAges.filter((d) => d <= 180).length / frontAges.length) : 0,
    sampleNew30Share: sampleAges.length ? round(sampleAges.filter((d) => d <= 30).length / sampleAges.length) : 0,
    sampleNew90Share: sampleAges.length ? round(sampleAges.filter((d) => d <= 90).length / sampleAges.length) : 0,
  };

  // Yeni ilan hizi: en yeni N ilanin en eskisi kac gun once eklendiyse N / gun
  let newPerDay: number | null = null;
  const newestTs = input.newest.map((l) => l.createdTs).filter((t): t is number => t !== null);
  if (newestTs.length >= 5) {
    const span = Math.max(1 / 24, (nowTs - Math.min(...newestTs)) / DAY);
    // Kucuk nislerde (ornek tum ilanlari kapsiyor) en az 1 gunluk pencere: tek gunluk aniden cok yuksek hiz cikmasin
    newPerDay = round(newestTs.length / (input.total <= newestTs.length ? Math.max(1, span) : span), 1);
  }

  const shopCounts = new Map<number, number>();
  for (const l of front) if (l.shopId !== null) shopCounts.set(l.shopId, (shopCounts.get(l.shopId) ?? 0) + 1);
  const topShops = [...shopCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([shopId, count]) => ({ shopId, count }));
  const shops = { frontUnique: shopCounts.size, frontTopShare: front.length ? round((topShops[0]?.count ?? 0) / front.length) : 0, top: topShops };

  const apparelShare = sample.length ? round(sample.filter((l) => APPAREL_RE.test(l.title)).length / sample.length) : 0;
  const personalizableShare = sample.length ? round(sample.filter((l) => l.personalizable).length / sample.length) : 0;
  const freshWinners = front.filter((l) => {
    const d = ageDays(l, nowTs);
    return d !== null && d <= 180 && l.favorites >= favorites.frontP75 && l.favorites > 0;
  }).length;

  return {
    keyword: normalizeKeyword(input.keyword),
    total: input.total,
    sampleSize: sample.length,
    price,
    favorites,
    views,
    age,
    newPerDay,
    shops,
    apparelShare,
    personalizableShare,
    freshWinners,
    tags: tagStats(sample, input.keyword),
    titleTerms: titleBigrams(sample.map((l) => l.title)),
  };
}

export type ReasonKey =
  | "competitionLow"
  | "competitionMid"
  | "competitionHigh"
  | "demandHigh"
  | "demandMid"
  | "demandLow"
  | "freshHigh"
  | "freshLow"
  | "freshWinners"
  | "dominated"
  | "spread"
  | "fastNew"
  | "notApparel"
  | "personalized"
  | "priceBand"
  | "tooFew";

export type Reason = { key: ReasonKey; tone: "good" | "bad" | "info"; params: Record<string, string | number> };

export type Opportunity = {
  score: number;
  verdict: "high" | "medium" | "low";
  demand: number;
  competition: number;
  freshness: number;
  reasons: Reason[];
};

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

/** Talep (on sayfa medyan favori, log), rekabet (toplam ilan, log), tazelik (on sayfadaki 180 gunluk ilan payi + yeni kazananlar). */
export function scoreNiche(m: NicheMetrics): Opportunity {
  const demand = Math.round(clamp((Math.log10(1 + m.favorites.frontMedian) / Math.log10(1 + 150)) * 100));
  const competition = Math.round(clamp(((Math.log10(Math.max(1, m.total)) - 2) / (Math.log10(250_000) - 2)) * 100));
  const winnersShare = m.sampleSize ? Math.min(1, m.freshWinners / Math.max(1, Math.min(FRONT_PAGE, m.sampleSize) * 0.25)) : 0;
  const freshness = Math.round(clamp((m.age.frontNew180Share * 0.6 + winnersShare * 0.4) * 100));
  let score = 0.45 * demand + 0.35 * (100 - competition) + 0.2 * freshness;
  // Tek magaza on sayfayi tutuyorsa giris zor
  if (m.shops.frontTopShare >= 0.25) score -= 8;
  // Cok az sonuc: talep de dusukse puan guvenilmez; ust sinir
  if (m.total < 50) score = Math.min(score, 55);
  score = Math.round(clamp(score));
  const verdict = score >= 60 ? "high" : score >= 40 ? "medium" : "low";

  const reasons: Reason[] = [];
  const total = m.total.toLocaleString("en-US");
  if (m.total < 50) reasons.push({ key: "tooFew", tone: "info", params: { total } });
  if (competition < 35) reasons.push({ key: "competitionLow", tone: "good", params: { total } });
  else if (competition < 70) reasons.push({ key: "competitionMid", tone: "info", params: { total } });
  else reasons.push({ key: "competitionHigh", tone: "bad", params: { total } });
  if (demand >= 60) reasons.push({ key: "demandHigh", tone: "good", params: { fav: m.favorites.frontMedian } });
  else if (demand >= 35) reasons.push({ key: "demandMid", tone: "info", params: { fav: m.favorites.frontMedian } });
  else reasons.push({ key: "demandLow", tone: "bad", params: { fav: m.favorites.frontMedian } });
  const pct = (x: number) => Math.round(x * 100);
  if (m.age.frontNew180Share >= 0.35) reasons.push({ key: "freshHigh", tone: "good", params: { pct: pct(m.age.frontNew180Share) } });
  else if (m.age.frontMedianDays !== null) reasons.push({ key: "freshLow", tone: "bad", params: { pct: pct(m.age.frontNew180Share), days: m.age.frontMedianDays } });
  if (m.freshWinners > 0) reasons.push({ key: "freshWinners", tone: "good", params: { count: m.freshWinners } });
  if (m.shops.frontTopShare >= 0.25) reasons.push({ key: "dominated", tone: "bad", params: { pct: pct(m.shops.frontTopShare) } });
  else if (m.shops.frontUnique >= 30) reasons.push({ key: "spread", tone: "good", params: { count: m.shops.frontUnique } });
  if (m.newPerDay !== null && m.newPerDay >= 20) reasons.push({ key: "fastNew", tone: "bad", params: { n: m.newPerDay } });
  if (m.sampleSize >= 10 && m.apparelShare < 0.5) reasons.push({ key: "notApparel", tone: "info", params: { pct: pct(m.apparelShare) } });
  if (m.personalizableShare >= 0.3) reasons.push({ key: "personalized", tone: "info", params: { pct: pct(m.personalizableShare) } });
  if (m.price) reasons.push({ key: "priceBand", tone: "info", params: { p25: m.price.p25.toFixed(2), median: m.price.median.toFixed(2), p75: m.price.p75.toFixed(2) } });
  return { score, verdict, demand, competition, freshness, reasons };
}

/** Kayitta saklanan ilk ilanlarin kisa ozeti (en fazla 24). */
export type TopListing = { id: number; title: string; price: number | null; favorites: number; ageDays: number | null; url: string; views: number | null };

export function topListings(sample: readonly NicheListing[], now: Date, limit = 24): TopListing[] {
  const nowTs = Math.floor(now.getTime() / 1000);
  return sample.slice(0, limit).map((l) => ({
    id: l.id,
    title: l.title.slice(0, 160),
    price: l.price,
    favorites: l.favorites,
    ageDays: l.createdTs ? Math.round((nowTs - l.createdTs) / DAY) : null,
    url: l.url.split("?")[0],
    views: l.views,
  }));
}
