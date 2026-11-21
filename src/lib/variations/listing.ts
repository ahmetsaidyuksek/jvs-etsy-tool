// Ilan (Listing) <-> genel varyasyon modeli donusumu. Saf; tum tutarlar SENT.
// Ilan depolamasi degismez: ListingVariation satirlari + priceMatrix (N'li anahtar) + priceVaryOn (eski adlar: size/color/both/variation:2).
// Bu modul formun kullandigi genel modeli (VariationModel) bu depolamadan kurar ve geri yazilacak parcalara cevirir.
//   listingToModel       : satirlar + matris + kip -> model (kayitli kip yoksa fiyatlardan cikarilir)
//   modelToListingParts  : model -> { satirlar, tam matris, priceVaryOn } (matris tek kaynak: tum kombinasyonlar, enabled:false dahil)
import type { PriceMatrixEntry } from "@/lib/listing-types";
import { priceModeToVaryOn, varyOnToPriceMode, type VaryOnAlias } from "./alias";
import { comboKey, priceModeIndex, sanitizeModel } from "./model";
import { inferModelPriceMode, listCells, listCombinations } from "./combos";
import { MAX_VARIATIONS, type ComboOverride, type PriceMode, type Variation, type VariationModel } from "./types";

/** Ilan satirinin model icin gereken alanlari. */
export type ListingRowLike = { propertyName: string; value: string; price?: number | null; isEnabled?: boolean };

/** Ozellik adlari ilk gorunme sirasiyla (sunucu ile ayni gruplama; bos adlar atilir). */
export function propertyNames(rows: readonly { propertyName: string }[]): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const n = r.propertyName.trim();
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

export type ListingModelInput = {
  rows: readonly ListingRowLike[];
  priceMatrix: readonly PriceMatrixEntry[];
  /** Kayitli kip (eski ad ya da yeni); bilinmiyorsa null */
  priceVaryOn: string | null;
  /** Ilan fiyati (sent) */
  priceCents: number;
};

/** Eski ya da yeni kip adini PriceMode'a cevirir ("none" | "all" | "variation:<i>"). */
export function varyOnToMode(v: string | null | undefined, variationCount: number): PriceMode | null {
  if (v === "none") return "none";
  if (v === "all") return variationCount === 0 ? "none" : "all";
  const m = /^variation:(\d+)$/.exec(v ?? "");
  if (m && Number(m[1]) < 2) return variationCount > Number(m[1]) ? (`variation:${Number(m[1])}` as PriceMode) : "all";
  return varyOnToPriceMode(v, variationCount);
}

/**
 * Ilandan genel model. Kombinasyon ayarlari = matris girdileri (+ eski deger "kapali" isaretleri kapali kombinasyona acilir).
 * Kip: kayitliysa o (variation:k kipinde k. varyasyonun deger fiyatlari matristen okunur; kombinasyon fiyatlari kullanilmaz),
 * degilse mevcut fiyatlardan cikarilir. Model sadece ilk MAX_VARIATIONS ozelligi icerir.
 */
export function listingToModel(input: ListingModelInput): VariationModel {
  const names = propertyNames(input.rows).slice(0, MAX_VARIATIONS);
  if (names.length === 0) return { variations: [], priceMode: "none", combos: [] };
  const variations: Variation[] = names.map((name) => {
    const values: Variation["values"] = [];
    for (const r of input.rows) {
      const v = r.value.trim();
      if (r.propertyName.trim() !== name || !v || values.some((x) => x.value === v)) continue;
      values.push({ value: v, ...(r.price != null && r.price > 0 ? { priceCents: r.price } : {}) });
    }
    return { name, isColor: false, values, groupPrices: [] };
  });
  const n = variations.length;
  const byKey = new Map<string, ComboOverride>();
  for (const e of input.priceMatrix) {
    if (e.keys.length !== n) continue;
    const c: ComboOverride = { keys: e.keys, priceCents: e.priceCents > 0 ? e.priceCents : null, costCents: null };
    if (e.enabled === false) c.enabled = false;
    byKey.set(comboKey(e.keys), c);
  }
  // Eski deger duzeyi "kapali": o degeri iceren tum kombinasyonlar kapali
  const offValues = variations.map(() => new Set<string>());
  for (const r of input.rows) {
    if (r.isEnabled !== false) continue;
    const i = names.indexOf(r.propertyName.trim());
    if (i < 0) continue;
    // Ayni deger baska satirda acik tanimliysa (kopya) kapali sayilmaz
    const anyOn = input.rows.some((x) => x.propertyName.trim() === names[i] && x.value.trim() === r.value.trim() && x.isEnabled !== false);
    if (!anyOn) offValues[i].add(r.value.trim());
  }
  if (offValues.some((s) => s.size > 0)) {
    for (const keys of listCombinations(variations)) {
      if (!keys.some((k, i) => offValues[i].has(k))) continue;
      const k = comboKey(keys);
      const cur = byKey.get(k);
      byKey.set(k, { keys, priceCents: cur?.priceCents ?? null, costCents: null, enabled: false });
    }
  }
  const combos = [...byKey.values()];
  const base = { priceCents: input.priceCents, costCents: null };
  const raw: VariationModel = { variations, priceMode: null, combos };
  const stored = varyOnToMode(input.priceVaryOn, n);
  const mode: PriceMode = stored ?? inferModelPriceMode(sanitizeModel(raw), base);
  const k = priceModeIndex(mode);
  if (k !== null && k < n) {
    // Tek varyasyona bagli kip: o varyasyonun deger fiyatlari matristen (once etkin kombinasyon); kombinasyon fiyatlari tutulmaz
    const first = new Map<string, number>();
    const firstOff = new Map<string, number>();
    for (const e of input.priceMatrix) {
      if (e.keys.length !== n) continue;
      const target = e.enabled === false ? firstOff : first;
      if (!target.has(e.keys[k])) target.set(e.keys[k], e.priceCents);
    }
    variations[k].values = variations[k].values.map((v) => {
      const p = first.get(v.value) ?? firstOff.get(v.value) ?? v.priceCents;
      const { priceCents: _drop, ...rest } = v;
      void _drop;
      return p != null && p > 0 ? { ...rest, priceCents: p } : rest;
    });
    return sanitizeModel({
      variations,
      priceMode: mode,
      combos: combos.filter((c) => c.enabled === false).map((c) => ({ ...c, priceCents: null })),
    });
  }
  if (mode === "none") return sanitizeModel({ variations, priceMode: mode, combos: combos.filter((c) => c.enabled === false).map((c) => ({ ...c, priceCents: null })) });
  return sanitizeModel({ variations, priceMode: mode, combos });
}

export type ListingParts = {
  /** Sirali satirlar (varyasyon sirasi, sonra deger sirasi); fiyat matriste oldugu icin deger fiyati yok */
  rows: { propertyName: string; value: string }[];
  priceMatrix: PriceMatrixEntry[];
  priceVaryOn: VaryOnAlias | null;
  /** Etkin kombinasyonlarin en dusuk fiyati (sent); varyasyon yoksa ilan fiyati */
  minPriceCents: number;
};

/** Modeli kaydedilecek parcalara cevirir: tam matris (her kombinasyonun etkin fiyati), kip eski adiyla. */
export function modelToListingParts(model: VariationModel, basePriceCents: number): ListingParts {
  if (model.variations.length === 0) return { rows: [], priceMatrix: [], priceVaryOn: null, minPriceCents: basePriceCents };
  const mode = model.priceMode ?? "all";
  const cells = listCells({ ...model, priceMode: mode }, { priceCents: basePriceCents, costCents: null });
  const priceMatrix: PriceMatrixEntry[] = cells.map((c) => ({ keys: c.keys, priceCents: c.priceCents, ...(c.enabled ? {} : { enabled: false as const }) }));
  const enabled = priceMatrix.filter((e) => e.enabled !== false);
  const prices = (enabled.length > 0 ? enabled : priceMatrix).map((e) => e.priceCents);
  return {
    rows: model.variations.flatMap((v) => v.values.map((x) => ({ propertyName: v.name, value: x.value }))),
    priceMatrix,
    priceVaryOn: priceModeToVaryOn(mode),
    minPriceCents: prices.length > 0 ? Math.min(...prices) : basePriceCents,
  };
}
