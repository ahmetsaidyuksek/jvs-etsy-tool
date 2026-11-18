// Ilan fiyat blogu durumu: saf yardimcilar (React yok). Fiyatlar SENT.
// Ilanda grup/renk kademesi saklanmaz; duzenleme icin matristen turetilir, yazarken kombinasyon bazli fiyata dokulur.
import {
  countEnabledCombos,
  inferListingPriceVaryOn,
  priceMatrixKey,
  type PriceMatrixEntry,
  type PriceVaryOn,
} from "@/lib/listing-types";
import { sizeGroupOf } from "@/lib/profiles/types";

/** Bloktan formun tuttugu deger. touched = kullanici fiyat/kombinasyonu ya da varyasyon degerlerini degistirdi. */
export type ListingPricingValue = {
  mode: PriceVaryOn;
  matrix: PriceMatrixEntry[];
  touched: boolean;
};

export type AxisVariation = {
  propertyName: string;
  value: string;
  isEnabled?: boolean;
  /** Sent; deger fiyati (matris yokken baslangic fiyati icin) */
  price?: number | null;
};

export type PricingAxes = {
  sizeName: string;
  colorName: string;
  sizes: string[];
  colors: string[];
  /** Devre disi (isEnabled=false) degerler */
  offSizes: Set<string>;
  offColors: Set<string>;
};

/** Ozellik adlari ilk gorunme sirasiyla (sunucu ile ayni gruplama: tam ad). */
export function propertyOrder(rows: readonly { propertyName: string }[]): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const n = r.propertyName.trim();
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Tam iki ozellik (1. = beden, 2. = renk) ve her birinde en az bir deger varsa eksenler; degilse null. */
export function deriveAxes(rows: readonly AxisVariation[]): PricingAxes | null {
  const names = propertyOrder(rows);
  if (names.length !== 2) return null;
  const pick = (name: string) => {
    const values: string[] = [];
    const anyOn = new Set<string>();
    for (const r of rows) {
      if (r.propertyName.trim() !== name) continue;
      const v = r.value.trim();
      if (!v) continue;
      if (!values.includes(v)) values.push(v);
      if (r.isEnabled !== false) anyOn.add(v);
    }
    return { values, off: new Set(values.filter((v) => !anyOn.has(v))) };
  };
  const a = pick(names[0]);
  const b = pick(names[1]);
  if (a.values.length === 0 || b.values.length === 0) return null;
  return {
    sizeName: names[0],
    colorName: names[1],
    sizes: a.values,
    colors: b.values,
    offSizes: a.off,
    offColors: b.off,
  };
}

export const comboKey = (size: string, color: string) => priceMatrixKey([size, color]);

/** En sik gecen fiyat; esitlikte en yuksek. Bos -> null. */
export function commonPrice(prices: readonly number[]): number | null {
  if (prices.length === 0) return null;
  const counts = new Map<number, number>();
  for (const p of prices) counts.set(p, (counts.get(p) ?? 0) + 1);
  let best: number | null = null;
  let bestN = 0;
  for (const [p, n] of counts) {
    if (n > bestN || (n === bestN && best !== null && p > best)) {
      best = p;
      bestN = n;
    }
  }
  return best;
}

type Lookup = Map<string, PriceMatrixEntry>;
const lookupOf = (m: readonly PriceMatrixEntry[]): Lookup => new Map(m.map((e) => [priceMatrixKey(e.keys), e]));

/**
 * Eksenlerin tum beden x renk kombinasyonlarini (beden sirasi, sonra renk sirasi) iceren tam matris.
 * Eksik kombinasyon: modun izin verdigi ayni beden/renk fiyati varsa o, yoksa matristeki en sik fiyat, yoksa fallback.
 * Sadece eksenlerde olan kombinasyonlar tutulur (silinenler dusurulur).
 */
export function fullMatrix(
  axes: PricingAxes,
  matrix: readonly PriceMatrixEntry[],
  mode: PriceVaryOn,
  fallbackCents: number,
): PriceMatrixEntry[] {
  const known = lookupOf(matrix);
  const all = matrix.map((e) => e.priceCents);
  const dflt = commonPrice(all) ?? fallbackCents;
  const bySize = new Map<string, number>();
  const byColor = new Map<string, number>();
  for (const e of matrix) {
    if (e.keys.length < 2) continue;
    if (!bySize.has(e.keys[0])) bySize.set(e.keys[0], e.priceCents);
    if (!byColor.has(e.keys[1])) byColor.set(e.keys[1], e.priceCents);
  }
  const out: PriceMatrixEntry[] = [];
  for (const s of axes.sizes) {
    for (const c of axes.colors) {
      const k = comboKey(s, c);
      const e = known.get(k);
      if (e) {
        out.push(e.enabled === false ? { keys: [s, c], priceCents: e.priceCents, enabled: false } : { keys: [s, c], priceCents: e.priceCents });
        continue;
      }
      let price = dflt;
      if (mode === "size") price = bySize.get(s) ?? dflt;
      else if (mode === "color") price = byColor.get(c) ?? dflt;
      out.push({ keys: [s, c], priceCents: price });
    }
  }
  return out;
}

/** Matris yokken: kombinasyon fiyati = ilk dolu deger fiyati (beden, renk), yoksa ilan fiyati. */
export function matrixFromValuePrices(rows: readonly AxisVariation[], axes: PricingAxes, listingCents: number): PriceMatrixEntry[] {
  const priceOf = (name: string, value: string): number | null => {
    const r = rows.find((x) => x.propertyName.trim() === name && x.value.trim() === value && x.price != null);
    return r?.price ?? null;
  };
  const out: PriceMatrixEntry[] = [];
  for (const s of axes.sizes) {
    for (const c of axes.colors) {
      out.push({ keys: [s, c], priceCents: priceOf(axes.sizeName, s) ?? priceOf(axes.colorName, c) ?? listingCents });
    }
  }
  return out;
}

/** Forma ilk deger: kayitli matris varsa onu (tamamlanmis), yoksa deger fiyatlarindan turetilmisini. */
export function initialPricing(
  rows: readonly AxisVariation[],
  stored: readonly PriceMatrixEntry[],
  storedMode: PriceVaryOn | null,
  listingCents: number,
): ListingPricingValue {
  const axes = deriveAxes(rows);
  if (!axes) return { mode: storedMode ?? inferListingPriceVaryOn(stored), matrix: [...stored], touched: false };
  const base = stored.length > 0 ? fullMatrix(axes, stored, storedMode ?? inferListingPriceVaryOn(stored), listingCents) : matrixFromValuePrices(rows, axes, listingCents);
  return { mode: storedMode ?? inferListingPriceVaryOn(base), matrix: base, touched: false };
}

// --- Kip tutarliligi ------------------------------------------------------------------------

/** Kombinasyonun bagli oldugu satir anahtari (kipe gore). */
function lineKey(mode: PriceVaryOn, s: string, c: string): string {
  return mode === "none" ? "" : mode === "size" ? s : mode === "color" ? c : `${s}\u0001${c}`;
}

/** Fiyatlar kipe uyuyor mu (tum kombinasyonlar, devre disi olanlar dahil; Etsy/pre-check ayni sekilde bakar). */
export function isConsistent(mode: PriceVaryOn, matrix: readonly PriceMatrixEntry[]): boolean {
  const seen = new Map<string, number>();
  for (const e of matrix) {
    if (e.keys.length < 2) continue;
    const k = lineKey(mode, e.keys[0], e.keys[1]);
    const prev = seen.get(k);
    if (prev === undefined) seen.set(k, e.priceCents);
    else if (prev !== e.priceCents) return false;
  }
  return true;
}

/**
 * Kipe gore birlestirir: her satirdaki (hepsi / beden / renk) en sik fiyat, esitlikte en yuksek, satirin tum kombinasyonlarina yazilir.
 * changed: en az bir fiyat degisti mi.
 */
export function applyMode(mode: PriceVaryOn, matrix: readonly PriceMatrixEntry[]): { matrix: PriceMatrixEntry[]; changed: boolean } {
  if (mode === "both") return { matrix: [...matrix], changed: false };
  const groups = new Map<string, number[]>();
  for (const e of matrix) {
    if (e.keys.length < 2) continue;
    const k = lineKey(mode, e.keys[0], e.keys[1]);
    groups.set(k, [...(groups.get(k) ?? []), e.priceCents]);
  }
  const chosen = new Map([...groups].map(([k, v]) => [k, commonPrice(v) as number]));
  let changed = false;
  const out = matrix.map((e) => {
    if (e.keys.length < 2) return e;
    const p = chosen.get(lineKey(mode, e.keys[0], e.keys[1])) as number;
    if (p === e.priceCents) return e;
    changed = true;
    return { ...e, priceCents: p };
  });
  return { matrix: out, changed };
}

// --- Gosterim degerleri ---------------------------------------------------------------------

/** Tum fiyatlar ayni ise o fiyat, degilse null ("karisik"). Bos -> null. */
function uniform(prices: readonly number[]): number | null {
  if (prices.length === 0) return null;
  return prices.every((p) => p === prices[0]) ? prices[0] : null;
}

export function allPrice(matrix: readonly PriceMatrixEntry[]): number | null {
  return uniform(matrix.map((e) => e.priceCents));
}
export function sizePrice(matrix: readonly PriceMatrixEntry[], size: string): number | null {
  return uniform(matrix.filter((e) => e.keys[0] === size).map((e) => e.priceCents));
}
export function colorPrice(matrix: readonly PriceMatrixEntry[], color: string): number | null {
  return uniform(matrix.filter((e) => e.keys[1] === color).map((e) => e.priceCents));
}
export function sizesPrice(matrix: readonly PriceMatrixEntry[], sizes: readonly string[]): number | null {
  const set = new Set(sizes);
  return uniform(matrix.filter((e) => set.has(e.keys[0])).map((e) => e.priceCents));
}

export type SizeRun = { group: string | null; sizes: string[] };

/** Bedenleri model grubuna gore (ilk gorunme sirasiyla) toplar; grupsuz bedenler group=null. Bitisik olmayan ayni grup birlesir. */
export function sizeRuns(sizes: readonly string[]): SizeRun[] {
  const out: SizeRun[] = [];
  for (const s of sizes) {
    const g = sizeGroupOf(s);
    const run = out.find((r) => r.group === g);
    if (run) run.sizes.push(s);
    else out.push({ group: g, sizes: [s] });
  }
  return out;
}

// --- Duzenleme ------------------------------------------------------------------------------

function mapWhere(matrix: readonly PriceMatrixEntry[], test: (size: string, color: string) => boolean, cents: number): PriceMatrixEntry[] {
  return matrix.map((e) => (e.keys.length >= 2 && test(e.keys[0], e.keys[1]) && e.priceCents !== cents ? { ...e, priceCents: cents } : e));
}

export const setAll = (m: readonly PriceMatrixEntry[], cents: number) => mapWhere(m, () => true, cents);
export const setSizes = (m: readonly PriceMatrixEntry[], sizes: readonly string[], cents: number) => {
  const set = new Set(sizes);
  return mapWhere(m, (s) => set.has(s), cents);
};
export const setColor = (m: readonly PriceMatrixEntry[], color: string, cents: number) => mapWhere(m, (_s, c) => c === color, cents);
export const setCell = (m: readonly PriceMatrixEntry[], size: string, color: string, cents: number) =>
  mapWhere(m, (s, c) => s === size && c === color, cents);

/** Toplu doldurma kapsami: beden ekseni ve renk ekseni. */
export type FillScope = { kind: "all" } | { kind: "group"; group: string } | { kind: "size"; size: string } | { kind: "color"; color: string };

export function scopeToValue(s: FillScope): string {
  return s.kind === "all" ? "all" : `${s.kind[0]}:${s.kind === "group" ? s.group : s.kind === "size" ? s.size : s.color}`;
}
export function scopeFromValue(v: string): FillScope {
  if (v.startsWith("g:")) return { kind: "group", group: v.slice(2) };
  if (v.startsWith("s:")) return { kind: "size", size: v.slice(2) };
  if (v.startsWith("c:")) return { kind: "color", color: v.slice(2) };
  return { kind: "all" };
}

export function setScope(m: readonly PriceMatrixEntry[], scope: FillScope, cents: number): PriceMatrixEntry[] {
  switch (scope.kind) {
    case "all":
      return setAll(m, cents);
    case "group":
      return mapWhere(m, (s) => sizeGroupOf(s) === scope.group, cents);
    case "size":
      return mapWhere(m, (s) => s === scope.size, cents);
    case "color":
      return setColor(m, scope.color, cents);
  }
}

/** Kombinasyonu ac/kapat. */
export function setEnabled(m: readonly PriceMatrixEntry[], test: (size: string, color: string) => boolean, enabled: boolean): PriceMatrixEntry[] {
  return m.map((e) => {
    if (e.keys.length < 2 || !test(e.keys[0], e.keys[1])) return e;
    if (enabled) {
      if (e.enabled === false) return { keys: e.keys, priceCents: e.priceCents };
      return e;
    }
    return e.enabled === false ? e : { ...e, enabled: false };
  });
}

// --- Varyasyon degisince esitleme -----------------------------------------------------------

export type KeyedVariation = { key: string; propertyName: string; value: string };

/**
 * Varyasyon satirlari degisince: ayni satirda (ayni ozellik) deger yeniden adlandirildiysa matris anahtarlari tasinir.
 * Eklenen/silinen degerler tam matris kurulurken (fullMatrix) halledilir. structural: deger kumesi degisti mi.
 */
export function syncPricingOnVariationChange(
  prev: readonly KeyedVariation[],
  next: readonly KeyedVariation[],
  pricing: ListingPricingValue,
): ListingPricingValue {
  const prevOrder = propertyOrder(prev);
  let matrix = pricing.matrix;
  let structural = false;
  const prevByKey = new Map(prev.map((r) => [r.key, r]));
  const nextKeys = new Set(next.map((r) => r.key));

  for (const r of next) {
    const p = prevByKey.get(r.key);
    if (!p) {
      if (r.value.trim()) structural = true;
      continue;
    }
    const oldV = p.value.trim();
    const newV = r.value.trim();
    if (p.propertyName.trim() !== r.propertyName.trim()) {
      structural = true;
      continue;
    }
    if (oldV === newV) continue;
    structural = true;
    const idx = prevOrder.indexOf(p.propertyName.trim());
    if (idx < 0 || idx > 1 || !oldV) continue;
    // Eski deger baska satirda duruyorsa (kopya) tasima yapma
    const stillThere = next.some((x) => x.key !== r.key && x.propertyName.trim() === p.propertyName.trim() && x.value.trim() === oldV);
    if (stillThere) continue;
    const exists = matrix.some((e) => e.keys[idx] === newV);
    if (exists) continue;
    matrix = matrix.map((e) => (e.keys[idx] === oldV ? { ...e, keys: e.keys.map((k, i) => (i === idx ? newV : k)) } : e));
  }
  for (const p of prev) if (!nextKeys.has(p.key) && p.value.trim()) structural = true;

  if (matrix === pricing.matrix && !structural) return pricing;
  return { ...pricing, matrix, touched: pricing.touched || structural };
}

// --- Kayit / dogrulama ----------------------------------------------------------------------

/** Sunucuya gidecek tam matris (tum kombinasyonlar, enabled:false dahil). */
export function matrixForSave(axes: PricingAxes, pricing: ListingPricingValue, fallbackCents: number): PriceMatrixEntry[] {
  return fullMatrix(axes, pricing.matrix, pricing.mode, fallbackCents);
}

/** Kayit oncesi blok hatasi; yok ise null. */
export function pricingProblem(
  rows: readonly AxisVariation[],
  pricing: ListingPricingValue,
  fallbackCents: number,
): string | null {
  const axes = deriveAxes(rows);
  if (!axes) return null;
  const m = matrixForSave(axes, pricing, fallbackCents);
  if (countEnabledCombos(rows.map((r) => ({ ...r, propertyName: r.propertyName.trim(), value: r.value.trim() })), m) === 0) {
    return "En az bir beden/renk kombinasyonu etkin olmalı.";
  }
  if (!isConsistent(pricing.mode, m)) return "Fiyatlar seçili fiyat kipine uymuyor; \"Kipe göre birleştir\" ile düzeltin.";
  return null;
}

/** Etkin / toplam kombinasyon sayisi (sunucu ile ayni kural). */
export function enabledCounts(rows: readonly AxisVariation[], pricing: ListingPricingValue, fallbackCents: number): { enabled: number; total: number } | null {
  const axes = deriveAxes(rows);
  if (!axes) return null;
  const m = matrixForSave(axes, pricing, fallbackCents);
  const trimmed = rows.map((r) => ({ ...r, propertyName: r.propertyName.trim(), value: r.value.trim() }));
  return { enabled: countEnabledCombos(trimmed, m), total: axes.sizes.length * axes.colors.length };
}
