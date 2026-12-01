// Nis "nabiz": ucretsiz acik kaynaklardan ABD trendleri, haberler ve arama cubugu analizi. Yalnizca OKUR.
// - Trendler: Google Trends gunluk RSS (ABD)
// - Haberler: Google News RSS arama
// - Arama cubugu: Google arama onerileri ("etsy <kelime>" + a-z) — Etsy kendi oneri adresini botlara kapatiyor (403).
import "server-only";

const UA = { "User-Agent": "Mozilla/5.0 (compatible; listing-tool/1.0)", "Accept-Language": "en-US,en;q=0.9" };
const cache = new Map<string, { at: number; data: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return data;
}

async function getText(url: string): Promise<string> {
  const r = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
const tag = (xml: string, name: string): string => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : "";
};
const tags = (xml: string, name: string): string[] => [...xml.matchAll(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "g"))].map((m) => m[1]);

export type NewsItem = { title: string; url: string; source: string; published: string | null };
export type TrendItem = { title: string; traffic: string; published: string | null; picture: string | null; news: NewsItem[] };

/** ABD gunluk arama trendleri (Google Trends). 30 dk onbellek. */
export async function getTrends(geo = "US"): Promise<TrendItem[]> {
  return cached(`trends:${geo}`, 30 * 60_000, async () => {
    const xml = await getText(`https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`);
    return tags(xml, "item").map((it) => ({
      title: tag(it, "title"),
      traffic: tag(it, "ht:approx_traffic"),
      published: tag(it, "pubDate") || null,
      picture: tag(it, "ht:picture") || null,
      news: tags(it, "ht:news_item")
        .slice(0, 3)
        .map((n) => ({ title: tag(n, "ht:news_item_title"), url: tag(n, "ht:news_item_url"), source: tag(n, "ht:news_item_source"), published: null })),
    }));
  });
}

/** Google News aramasi (ABD, Ingilizce). 30 dk onbellek. */
export async function getNews(query: string): Promise<NewsItem[]> {
  const q = query.trim().slice(0, 120) || "trending gifts";
  return cached(`news:${q.toLowerCase()}`, 30 * 60_000, async () => {
    const xml = await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`);
    return tags(xml, "item")
      .slice(0, 30)
      .map((it) => {
        const raw = tag(it, "title");
        const source = tag(it, "source");
        return { title: source && raw.endsWith(` - ${source}`) ? raw.slice(0, -(source.length + 3)) : raw, url: tag(it, "link"), source, published: tag(it, "pubDate") || null };
      });
  });
}

async function suggest(q: string): Promise<string[]> {
  const txt = await getText(`https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us&q=${encodeURIComponent(q)}`);
  const j = JSON.parse(txt) as [string, string[]];
  return Array.isArray(j?.[1]) ? j[1] : [];
}

export type SearchPhrase = { phrase: string; hits: number; firstRank: number };
export type SearchAnalysis = {
  keyword: string;
  /** Alicilarin yazdigi ifadeler ("etsy" atilmis), en cok gorulen ustte */
  phrases: SearchPhrase[];
  /** Ifadelerde en sik gecen ek sozcukler (kelimenin kendisi ve dolgu sozcukleri haric) */
  modifiers: { word: string; count: number }[];
  /** Kim ariyor: kitle sozcukleri (mom, teacher, kids...) */
  audiences: { word: string; count: number }[];
  /** Urun turu sozcukleri (shirt, sweatshirt, svg...) */
  products: { word: string; count: number }[];
};

const SITE_NOISE = /(cookie|policy|policies|login|log in|sign in|seller|sellers|fees|fee|app|coupon|coupons|promo|refund|return|returns|customer service|reviews?|rules|scam|account|stock|careers?|headquarters|phone number)/;
const STOP = new Set(["etsy", "for", "the", "a", "an", "and", "of", "to", "in", "with", "on", "my", "your", "is", "it", "near", "me"]);
const AUDIENCE = ["mom", "mama", "dad", "papa", "teacher", "teachers", "nurse", "nurses", "kids", "kid", "toddler", "baby", "women", "womens", "men", "mens", "girls", "boys", "grandma", "nana", "grandpa", "family", "couple", "couples", "wife", "husband", "sister", "brother", "friend", "friends", "bridesmaid", "bride", "team", "coworker", "boss", "student", "students", "aunt", "uncle", "son", "daughter"];
const PRODUCT = ["shirt", "shirts", "tshirt", "tee", "tees", "sweatshirt", "sweatshirts", "hoodie", "hoodies", "crewneck", "svg", "png", "sticker", "mug", "tumbler", "hat", "tote", "bag", "decor", "sign", "ornament", "gift", "gifts", "printable", "digital", "pattern", "necklace", "earrings", "bracelet", "custom", "personalized"];

/**
 * Arama cubugu analizi: "etsy <kelime>" ve "etsy <kelime> a..z" onerileri toplanir; ifadeler tekrar sayisi ve
 * siralamasina gore dizilir; ek sozcukler, kitle ve urun sozcukleri sayilir. 6 saat onbellek.
 */
export async function analyzeSearchBar(keyword: string): Promise<SearchAnalysis> {
  const kw = keyword.toLowerCase().replace(/[^a-z0-9&' -]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!kw) return { keyword: kw, phrases: [], modifiers: [], audiences: [], products: [] };
  return cached(`sbar:${kw}`, 6 * 3600_000, async () => {
    // Kelimenin ozu (urun sozcukleri haric): oneri bunlardan birini icermeli
    const core = kw.split(" ").filter((w) => !PRODUCT.includes(w) && !STOP.has(w));
    if (core.length === 0) core.push(...kw.split(" "));
    const seeds = [`etsy ${kw}`, `${kw} etsy`, ...Array.from("abcdefghijklmnopqrstuvwxyz", (c) => `etsy ${kw} ${c}`)];
    const map = new Map<string, SearchPhrase>();
    for (let i = 0; i < seeds.length; i += 7) {
      const batch = await Promise.all(seeds.slice(i, i + 7).map((s) => suggest(s).catch(() => [] as string[])));
      for (const list of batch)
        list.forEach((raw, rank) => {
          const phrase = raw.toLowerCase().replace(/\betsy\b/g, " ").replace(/\s+/g, " ").trim();
          // Etsy sitesiyle ilgili genel aramalar (cookie policy, login...) ve kelimeyle ilgisiz oneriler atilir
          if (!phrase || phrase === kw || SITE_NOISE.test(phrase) || !core.some((w) => phrase.split(" ").includes(w))) return;
          const cur = map.get(phrase);
          if (cur) {
            cur.hits++;
            cur.firstRank = Math.min(cur.firstRank, rank);
          } else map.set(phrase, { phrase, hits: 1, firstRank: rank });
        });
    }
    const phrases = [...map.values()].sort((a, b) => b.hits - a.hits || a.firstRank - b.firstRank || a.phrase.localeCompare(b.phrase)).slice(0, 120);
    const kwWords = new Set(kw.split(" "));
    const count = new Map<string, number>();
    for (const p of phrases) for (const w of new Set(p.phrase.split(" "))) if (w.length > 1 && !STOP.has(w) && !kwWords.has(w)) count.set(w, (count.get(w) ?? 0) + 1);
    const sorted = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([word, c]) => ({ word, count: c }));
    return {
      keyword: kw,
      phrases,
      modifiers: sorted.filter((x) => !AUDIENCE.includes(x.word) && !PRODUCT.includes(x.word)).slice(0, 30),
      audiences: sorted.filter((x) => AUDIENCE.includes(x.word)).slice(0, 20),
      products: sorted.filter((x) => PRODUCT.includes(x.word)).slice(0, 20),
    };
  });
}
