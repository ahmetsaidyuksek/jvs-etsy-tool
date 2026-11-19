// Turkce duyarsiz arama: kucuk harf + I/İ/ı/ş/ğ/ç/ö/ü normallestirme, eslestirme ve siralama (saf mantik).

const MAP: Record<string, string> = { ı: "i", İ: "i", ş: "s", Ş: "s", ğ: "g", Ğ: "g", ç: "c", Ç: "c", ö: "o", Ö: "o", ü: "u", Ü: "u" };

export function normalizeTr(input: string | null | undefined): string {
  if (!input) return "";
  let out = "";
  for (const ch of input) out += MAP[ch] ?? ch;
  return out
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const MIN_QUERY_LENGTH = 2;
export const GROUP_LIMIT = 8;

export function queryTokens(query: string): string[] {
  return normalizeTr(query).split(" ").filter(Boolean);
}

export type Candidate<T> = {
  item: T;
  /** Birincil alan (ornegin kod/baslik) ve ikincil alanlar */
  primary: string;
  secondary?: (string | null | undefined)[];
};

/**
 * Puan: 0 = eslesmez. Tum sorgu parcalari (bosluga gore) birincil+ikincil metinde gecmeli.
 * Tam esitlik > onek > kelime basi > icerir; birincil alan ikincilden daha degerli.
 */
export function scoreText(tokens: readonly string[], primary: string, secondary: readonly (string | null | undefined)[] = []): number {
  if (tokens.length === 0) return 0;
  const p = normalizeTr(primary);
  const s = secondary.map((x) => normalizeTr(x));
  let total = 0;
  for (const t of tokens) {
    let best = 0;
    if (p === t) best = 100;
    else if (p.startsWith(t)) best = 80;
    else if (p.includes(` ${t}`) || p.includes(`-${t}`)) best = 60;
    else if (p.includes(t)) best = 40;
    else {
      for (const x of s) {
        if (!x) continue;
        if (x === t) best = Math.max(best, 30);
        else if (x.startsWith(t)) best = Math.max(best, 25);
        else if (x.includes(t)) best = Math.max(best, 15);
      }
    }
    if (best === 0) return 0;
    total += best;
  }
  return total / tokens.length;
}

export function rank<T>(query: string, candidates: readonly Candidate<T>[], limit: number): T[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];
  const scored: { item: T; score: number; len: number; idx: number }[] = [];
  candidates.forEach((c, idx) => {
    const score = scoreText(tokens, c.primary, c.secondary);
    if (score > 0) scored.push({ item: c.item, score, len: c.primary.length, idx });
  });
  scored.sort((a, b) => b.score - a.score || a.len - b.len || a.idx - b.idx);
  return scored.slice(0, limit).map((x) => x.item);
}

// --- Sonuc tipleri + statik girisler -----------------------------------------------------------

export type SearchGroup = "action" | "page" | "sku" | "listing" | "section" | "profile";

export type SearchHit = { id: string; group: SearchGroup; title: string; subtitle?: string; href: string };

export type StaticEntry = { id: string; group: "page" | "action"; title: string; href: string; keywords?: string[] };

export function matchStatic(query: string, entries: readonly StaticEntry[], limit: number): SearchHit[] {
  return rank(
    query,
    entries.map((e) => ({ item: e, primary: e.title, secondary: e.keywords })),
    limit,
  ).map((e) => ({ id: e.id, group: e.group, title: e.title, href: e.href }));
}

export const GROUP_LABELS: Record<SearchGroup, string> = {
  action: "Hızlı işlemler",
  page: "Sayfalar",
  sku: "Tasarımlar (SKU)",
  listing: "İlanlar",
  section: "Bölümler",
  profile: "Profiller",
};

export const GROUP_ORDER: SearchGroup[] = ["action", "page", "section", "sku", "listing", "profile"];

export function groupHits(hits: readonly SearchHit[]): { group: SearchGroup; label: string; hits: SearchHit[] }[] {
  return GROUP_ORDER.map((group) => ({ group, label: GROUP_LABELS[group], hits: hits.filter((h) => h.group === group) })).filter((g) => g.hits.length > 0);
}
