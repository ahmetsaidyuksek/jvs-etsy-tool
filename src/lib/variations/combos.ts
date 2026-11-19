// Kombinasyonlar, etkin/devre disi cozumu, fiyat/maliyet cozumu ve fiyat kipi. Saf; tum tutarlar SENT.
//
// FIYAT/MALIYET ONCELIGI (tek kaynak; maliyet fiyatla ayni sirayi bagimsiz izler)
//   Bir varyasyon icin "deger zinciri": [degerin kendi fiyati, degerin grubunun fiyati].
//   - null (eski, kayitli kip yok): kombinasyon > renk OLMAYAN ilk varyasyonun deger fiyati > baz
//       (grup ve renk fiyatlari yok sayilir; eski satirlarda hicbir sey degismez)
//   - none        : baz
//   - variation:i : i. varyasyonun deger zinciri > baz   (kombinasyon ayari YOK SAYILIR; fiyat yalniz o varyasyona baglidir)
//   - all         : kombinasyon > 0. varyasyon zinciri > 1. varyasyon zinciri > 2. varyasyon zinciri > baz
//   Eski "both" kipi birebir "all"dir (hucre > beden > beden grubu > renk > baz = kombinasyon > v0 deger > v0 grup > v1 deger > baz).
//   Eski eslestirme: none->none, size->variation:<beden>, color->variation:<renk>, both->all.
import { comboKey, groupOf, priceModeIndex } from "./model";
import {
  MAX_VARIATIONS,
  type BasePrice,
  type ComboOverride,
  type GroupPrice,
  type PriceMode,
  type Variation,
  type VariationModel,
  type VariationValue,
} from "./types";

export type CellValues = {
  keys: string[];
  priceCents: number;
  costCents: number | null;
  /** Fiyat kombinasyona ozel mi (deger/grup/baz degil) */
  priceOverridden: boolean;
  costOverridden: boolean;
  /** Kombinasyon sunuluyor mu (false = Etsy'de is_enabled:false) */
  enabled: boolean;
};

/** Kartezyen carpim: her varyasyondan bir deger. Varyasyon yoksa tek (bos) kombinasyon. */
export function listCombinations(variations: readonly Pick<Variation, "values">[]): string[][] {
  let combos: string[][] = [[]];
  for (const v of variations) combos = combos.flatMap((c) => v.values.map((x) => [...c, x.value]));
  return combos;
}

/** Urun sayisi = degerlerin carpimi (varyasyon yoksa 1). */
export function productCount(variations: readonly Pick<Variation, "values">[]): number {
  return variations.reduce((n, v) => n * Math.max(v.values.length, 1), 1);
}

function groupPrice(v: Variation, value: string): GroupPrice | undefined {
  const g = groupOf(value);
  return g ? v.groupPrices.find((x) => x.group === g) : undefined;
}

const firstNonNull = <T>(xs: readonly (T | null | undefined)[]): T | null => {
  for (const x of xs) if (x != null) return x;
  return null;
};

type Chain = (v: VariationValue | undefined, g: GroupPrice | undefined) => (number | null | undefined)[];
const priceChain: Chain = (v, g) => [v?.priceCents, g?.priceCents];
const costChain: Chain = (v, g) => [v?.costCents, g?.costCents];

/**
 * Kombinasyon cozucu: kombinasyon ayarlari bir kez indekslenir (2500 urunde bile hizli).
 * Dondurulen fonksiyon verilen anahtarlar icin etkin fiyat/maliyet/etkin degerini verir.
 */
export function makeResolver(model: VariationModel, base: BasePrice): (keys: readonly string[]) => CellValues {
  const overrides = new Map<string, ComboOverride>(model.combos.map((c) => [comboKey(c.keys), c]));
  const vars = model.variations;
  const mode = model.priceMode;
  const k = priceModeIndex(mode);
  const firstNonColor = vars.findIndex((v) => !v.isColor);

  return (keys) => {
    const ov = overrides.get(comboKey(keys));
    const vals = vars.map((v, i) => v.values.find((x) => x.value === keys[i]));
    const grps = vars.map((v, i) => groupPrice(v, keys[i] ?? ""));
    const resolve = (chain: Chain, own: number | null | undefined, fallback: number | null): number | null => {
      const level = (i: number) => chain(vals[i], grps[i]);
      switch (mode) {
        case "none":
          return fallback;
        case "all":
          return firstNonNull([own, ...vars.flatMap((_, i) => level(i)), fallback]);
        case null:
          return firstNonNull([own, firstNonColor >= 0 ? level(firstNonColor)[0] : null, fallback]);
        default:
          return k !== null && k < vars.length ? firstNonNull([...level(k), fallback]) : fallback;
      }
    };
    const price = resolve(priceChain, ov?.priceCents, base.priceCents) ?? base.priceCents;
    const cost = resolve(costChain, ov?.costCents, base.costCents);
    const comboCounts = mode === null || mode === "all";
    return {
      keys: [...keys],
      priceCents: price,
      costCents: cost,
      priceOverridden: comboCounts && ov?.priceCents != null,
      costOverridden: comboCounts && ov?.costCents != null,
      enabled: ov?.enabled !== false,
    };
  };
}

/** Tek kombinasyonun etkin degerleri. */
export function resolveCell(model: VariationModel, base: BasePrice, keys: readonly string[]): CellValues {
  return makeResolver(model, base)(keys);
}

/** Tum kombinasyonlarin etkin degerleri (varyasyon sirasiyla). */
export function listCells(model: VariationModel, base: BasePrice): CellValues[] {
  const resolve = makeResolver(model, base);
  return listCombinations(model.variations).map((c) => resolve(c));
}

/** Kombinasyon etkin mi (ayar yoksa etkin). */
export function isComboEnabled(combos: readonly ComboOverride[], keys: readonly string[]): boolean {
  const k = comboKey(keys);
  return combos.find((c) => comboKey(c.keys) === k)?.enabled !== false;
}

/** Etkin kombinasyon sayisi (yalnizca var olan degerlere ait ayarlar sayilir). */
export function enabledCount(model: Pick<VariationModel, "variations" | "combos">): number {
  const sets = model.variations.map((v) => new Set(v.values.map((x) => x.value)));
  const off = new Set(
    model.combos
      .filter((c) => c.enabled === false && c.keys.length === sets.length && c.keys.every((k, i) => sets[i].has(k)))
      .map((c) => comboKey(c.keys)),
  );
  return productCount(model.variations) - off.size;
}

/**
 * Kombinasyonlari etkin/devre disi yapar; yeni dizi dondurur. Etkin yapilinca enabled kaldirilir;
 * fiyat, maliyet ve devre disi bilgisi kalmayan ayarlar silinir.
 */
export function setCombosEnabled(combos: readonly ComboOverride[], targets: readonly (readonly string[])[], enabled: boolean): ComboOverride[] {
  const set = new Set(targets.map((t) => comboKey(t)));
  const out: ComboOverride[] = [];
  const seen = new Set<string>();
  for (const o of combos) {
    const k = comboKey(o.keys);
    seen.add(k);
    if (!set.has(k)) {
      out.push(o);
      continue;
    }
    const next: ComboOverride = { keys: o.keys, priceCents: o.priceCents, costCents: o.costCents };
    if (!enabled) next.enabled = false;
    if (next.priceCents != null || next.costCents != null || next.enabled === false) out.push(next);
  }
  if (!enabled) {
    for (const t of targets) {
      const k = comboKey(t);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ keys: [...t], priceCents: null, costCents: null, enabled: false });
    }
  }
  return out;
}

// --- Fiyat kipi ---------------------------------------------------------------------------

/**
 * Fiyatlardan kip cikarir (kayitli kip yokken): hepsi esit -> none; fiyat yalnizca tek bir varyasyonun degerine bagli -> variation:i
 * (en kucuk i); aksi halde all. Devre disi kombinasyonlar sayilmaz. Eski beden/renk cikarimiyla ayni sonucu verir.
 */
export function inferPriceMode(rows: readonly { keys: readonly string[]; price: number }[]): PriceMode {
  if (rows.length === 0 || rows.every((r) => r.price === rows[0].price)) return "none";
  const n = Math.max(...rows.map((r) => r.keys.length));
  for (let i = 0; i < n; i++) {
    const by = new Map<string, number>();
    let ok = true;
    for (const r of rows) {
      const key = r.keys[i] ?? "";
      if ((by.get(key) ?? r.price) !== r.price) {
        ok = false;
        break;
      }
      by.set(key, r.price);
    }
    if (ok) return `variation:${i}`;
  }
  return "all";
}

/** Modelin etkin fiyatlarindan kip cikarir; "eski kural"a gore (priceMode null) hesaplanir. */
export function inferModelPriceMode(model: VariationModel, base: BasePrice): PriceMode {
  const legacy: VariationModel = { ...model, priceMode: null };
  return inferPriceMode(listCells(legacy, base).filter((c) => c.enabled).map((c) => ({ keys: c.keys, price: c.priceCents })));
}

/** Kayitli kip varsa o, yoksa cikarilan kip. */
export function resolvePriceMode(model: VariationModel, base: BasePrice): PriceMode {
  return model.priceMode ?? inferModelPriceMode(model, base);
}

/** Kip bu varyasyon sayisiyla gecerli mi; degilse Turkce hata. */
export function validatePriceMode(mode: PriceMode | null, variationCount: number): string | null {
  if (mode === null || mode === "none") return null;
  if (variationCount === 0) return "Varyasyon yokken fiyat kipi 'Değişmesin' olmalı";
  if (mode === "all") return null;
  const i = priceModeIndex(mode);
  if (i === null || i >= Math.min(variationCount, MAX_VARIATIONS)) return "Fiyat kipi var olmayan bir varyasyonu gösteriyor";
  return null;
}

/** Fiyatin hangi varyasyon dizinlerine bagli oldugu (price_on_property icin): none -> [], variation:i -> [i], all -> hepsi. */
export function priceModeIndices(mode: PriceMode | null, variationCount: number): number[] {
  if (mode === null || mode === "none") return [];
  if (mode === "all") return Array.from({ length: variationCount }, (_, i) => i);
  const i = priceModeIndex(mode);
  return i !== null && i < variationCount ? [i] : [];
}
