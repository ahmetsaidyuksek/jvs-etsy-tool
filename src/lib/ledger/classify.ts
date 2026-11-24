// Etsy hesap hareketi siniflandirmasi: SAF modul ("server-only" yok).
// ONEMLI: Etsy `ledger_type`, `reference_type` ve `description` degerlerini BELGELEMEZ. Bu yuzden burada sabit bir enum
// "dogru" kabul edilmez: varsayilan siniflandirma anahtar kelime sezgisidir ve kullanici her (tip, referans, aciklama) uclusu
// icin kategoriyi elle ezebilir (Setting `ledger_type_map`).

export const LEDGER_CATEGORIES = ["sale", "refund", "etsy_fee", "marketing", "shipping_label", "tax", "payout", "other"] as const;
export type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

export const LEDGER_TYPE_MAP_KEY = "ledger_type_map";

export function isLedgerCategory(v: unknown): v is LedgerCategory {
  return typeof v === "string" && (LEDGER_CATEGORIES as readonly string[]).includes(v);
}

export type LedgerTuple = { ledgerType: string; referenceType: string; description: string };

const MAX_DESC_KEY = 80;

/** Aciklamadaki degisken kisimlar (siparis no, tutar vb. rakamlar) "#" olur ki ayni tur tek satirda toplansin. */
export function normalizeDescription(description: string): string {
  return (description ?? "")
    .toLowerCase()
    .replace(/\d+(?:[.,]\d+)*/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DESC_KEY);
}

/** Ezme anahtari: "<ledger_type>|<reference_type>|<normalize aciklama>" (kucuk harf). */
export function tupleKey(t: LedgerTuple): string {
  return `${(t.ledgerType ?? "").trim().toLowerCase()}|${(t.referenceType ?? "").trim().toLowerCase()}|${normalizeDescription(t.description)}`;
}

// Sira onemli: ilk eslesen kazanir.
const RULES: { category: LedgerCategory; re: RegExp }[] = [
  { category: "payout", re: /disburse|deposit|payout|bank transfer/ },
  { category: "refund", re: /refund/ },
  // "ad"/"ads" yalnizca ayri kelime olarak (ornegin "load", "bad" eslesmez)
  { category: "marketing", re: /offsite|off-site|prolist|promoted|etsy ads|\bads?\b|advertis/ },
  { category: "shipping_label", re: /shipping[_ -]?label|postage|\blabel/ },
  { category: "tax", re: /\bvat\b|\btax(?:es)?\b|\bgst\b/ },
  { category: "etsy_fee", re: /\bfees?\b|listing|transaction|processing|renew|regulatory/ },
  { category: "sale", re: /payment|\bsales?\b|\border\b|receipt/ },
];

/** Anahtar kelime sezgisiyle varsayilan kategori (ezme olmadan). */
export function heuristicCategory(t: LedgerTuple): LedgerCategory {
  const hay = `${t.ledgerType} ${t.referenceType} ${t.description}`.toLowerCase();
  for (const r of RULES) if (r.re.test(hay)) return r.category;
  return "other";
}

export type LedgerOverrides = Record<string, LedgerCategory>;

/** Setting JSON'unu savunmaci okur; gecersiz kayitlar atlanir. */
export function parseOverrides(json: string | null | undefined): LedgerOverrides {
  if (!json) return {};
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: LedgerOverrides = {};
    for (const [k, c] of Object.entries(v as Record<string, unknown>)) if (isLedgerCategory(c)) out[k] = c;
    return out;
  } catch {
    return {};
  }
}

/** Kullanici ezmesi varsa o, yoksa sezgi. */
export function classifyEntry(t: LedgerTuple, overrides: LedgerOverrides = {}): LedgerCategory {
  return overrides[tupleKey(t)] ?? heuristicCategory(t);
}

/** Ezmeyi ekler/kaldirir (category null = otomatige don). Yeni nesne dondurur. */
export function withOverride(overrides: LedgerOverrides, key: string, category: LedgerCategory | null): LedgerOverrides {
  const next = { ...overrides };
  if (category === null) delete next[key];
  else next[key] = category;
  return next;
}

export type TupleGroup = LedgerTuple & { key: string; count: number; sumCents: number };

/** Ham (tip, referans, aciklama) gruplarini normalize anahtarla birlestirir; sira: en cok kayit once. */
export function groupTuples(rows: readonly { ledgerType: string; referenceType: string; description: string; count: number; sumCents: number }[]): TupleGroup[] {
  const map = new Map<string, TupleGroup>();
  for (const r of rows) {
    const key = tupleKey(r);
    const g = map.get(key);
    if (g) {
      g.count += r.count;
      g.sumCents += r.sumCents;
    } else {
      map.set(key, { ledgerType: r.ledgerType, referenceType: r.referenceType, description: normalizeDescription(r.description), key, count: r.count, sumCents: r.sumCents });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
