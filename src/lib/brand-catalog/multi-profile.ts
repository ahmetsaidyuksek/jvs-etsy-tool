// Cok modelli (ya da tek modelli) profil varyasyonlari: SAF.
//  - 1 model: Size x Color; 2+ model: Style x Size x Color (Etsy 3 varyasyon).
//  - Bedenler ve renkler tum modellerin birlesimi (renkler A-Z); bir modelde olmayan beden/renk ve modelin beden x renk
//    tablosunda kapali olanlar kombinasyonda KAPATILIR (enabled:false).
//  - Maliyet: modelin beden maliyeti + genel maliyetler (Ayarlar). Tek modelde beden degerine, cok modelde kombinasyona yazilir.
import { VARIATION_OPTIONS_MAX } from "@/lib/etsy/limits";
import { MAX_PRODUCTS, MAX_PRODUCTS_THREE_VARIATIONS } from "@/lib/etsy/limits";
import { etsyColorName } from "./catalog";
import { comboKey, sortColors } from "./model-core";
import type { CatalogShade, CatalogStyle } from "./types";

export const STYLE_LABEL_MAX = 20;
export type ModelColor = { id: string; name: string; shade: CatalogShade };
export type BuildModel = { style: CatalogStyle; label: string; colors: ModelColor[] };

/** Profil girdisindeki varyasyonlar (DOLAR), variationsInputSchema ile ayni bicim. */
export type VariationsInput = {
  variations: { name: string; isColor: boolean; values: { value: string; shade?: CatalogShade; cost?: number | null; price?: number | null }[] }[];
  priceMode: string | null;
  combos: { keys: string[]; cost?: number | null; price?: number | null; enabled?: boolean }[];
};

export type ModelGap = { label: string; missingSizes: string[]; missingColors: string[]; closed: number };

export type BuildReport = {
  sizes: string[];
  colors: string[];
  gaps: ModelGap[];
  products: number;
  enabled: number;
  cap: number;
  errors: string[];
  warnings: string[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Varsayilan Style etiketi: modelin turu, yoksa kodu/adi (Etsy degeri <= 20 karakter). */
export const defaultStyleLabel = (s: CatalogStyle): string => (s.kind || s.style || s.name).trim().slice(0, STYLE_LABEL_MAX);

export function buildModelsVariations(models: readonly BuildModel[], extraCost: number): { input: VariationsInput; report: BuildReport } {
  const errors: string[] = [];
  const warnings: string[] = [];
  // Bedenler: sira korunarak birlesim (ana model once)
  const sizes: string[] = [];
  for (const m of models) for (const s of m.style.sizes) if (!sizes.includes(s)) sizes.push(s);
  // Renkler: birlesim, A-Z; ayni ad (buyuk/kucuk harf) tek renk
  const byName = new Map<string, ModelColor>();
  for (const m of models) for (const c of m.colors) if (!byName.has(c.name.toLowerCase())) byName.set(c.name.toLowerCase(), c);
  const colors = sortColors([...byName.values()], "alpha");
  const colorValue = (c: ModelColor) => etsyColorName(c.name);

  const multi = models.length > 1;
  const labels = models.map((m) => m.label.trim().slice(0, STYLE_LABEL_MAX));
  if (multi && new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) errors.push("dupLabels");
  if (multi && labels.some((l) => !l)) errors.push("emptyLabel");
  if (sizes.length === 0) errors.push("noSizes");
  if (colors.length === 0) errors.push("noColors");
  if (sizes.length > VARIATION_OPTIONS_MAX) errors.push("tooManySizes");
  if (colors.length > VARIATION_OPTIONS_MAX) errors.push("tooManyColors");

  /** Model bu beden-rengi sunuyor mu? */
  const offers = (m: BuildModel, size: string, c: ModelColor) => {
    if (!m.style.sizes.includes(size)) return false;
    const own = m.colors.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
    if (!own) return false;
    return !(m.style.unavailable ?? []).includes(comboKey(size, own.id));
  };
  const costOf = (m: BuildModel, size: string): number | null => {
    const base = m.style.costs?.[size];
    if (base === undefined && !extraCost) return null;
    return round2((base ?? 0) + extraCost);
  };

  const combos: VariationsInput["combos"] = [];
  let enabled = 0;
  const gaps: ModelGap[] = models.map((m, i) => ({
    label: labels[i] || m.style.name,
    missingSizes: sizes.filter((s) => !m.style.sizes.includes(s)),
    missingColors: colors.filter((c) => !m.colors.some((x) => x.name.toLowerCase() === c.name.toLowerCase())).map((c) => c.name),
    closed: 0,
  }));

  if (multi) {
    models.forEach((m, i) => {
      for (const s of sizes)
        for (const c of colors) {
          const keys = [labels[i], s, colorValue(c)];
          if (!offers(m, s, c)) {
            combos.push({ keys, enabled: false });
            gaps[i].closed++;
          } else {
            enabled++;
            const cost = costOf(m, s);
            if (cost !== null) combos.push({ keys, cost });
          }
        }
    });
  } else if (models.length === 1) {
    const m = models[0];
    for (const s of sizes)
      for (const c of colors) {
        if (offers(m, s, c)) enabled++;
        else {
          combos.push({ keys: [s, colorValue(c)], enabled: false });
          gaps[0].closed++;
        }
      }
  }

  const sizeVar = {
    name: "Size",
    isColor: false,
    values: sizes.map((s) => ({ value: s, ...(!multi && models[0] ? { cost: costOf(models[0], s) } : {}) })),
  };
  const colorVar = { name: "Color", isColor: true, values: colors.map((c) => ({ value: colorValue(c), shade: c.shade })) };
  const variations = multi ? [{ name: "Style", isColor: false, values: labels.map((l) => ({ value: l })) }, sizeVar, colorVar] : [sizeVar, colorVar];

  const products = variations.reduce((a, v) => a * Math.max(1, v.values.length), 1);
  const cap = multi ? MAX_PRODUCTS_THREE_VARIATIONS : MAX_PRODUCTS;
  if (products > cap) errors.push("tooManyProducts");
  if (enabled === 0 && sizes.length && colors.length) errors.push("noneEnabled");
  if (models.some((m) => m.colors.length === 0)) warnings.push("modelNoColors");
  if (models.some((m) => !m.style.costs || Object.keys(m.style.costs).length === 0)) warnings.push("noCosts");

  return {
    input: { variations, priceMode: "none", combos },
    report: { sizes, colors: colors.map((c) => c.name), gaps, products, enabled, cap, errors, warnings },
  };
}

/**
 * "Modellerden guncelle": yeni kurulan varyasyonlara eski FIYATLARI tasir (deger ve kombinasyon fiyatlari, ayni ad/anahtar),
 * fiyat kipini korur. Maliyet ve acik/kapali modelden gelir.
 */
export function mergePrices(
  next: VariationsInput,
  prev: { variations: { name: string; values: { value: string; priceCents?: number | null }[] }[]; priceMode: string | null; combos: { keys: string[]; priceCents: number | null }[] },
): VariationsInput {
  const prevVal = new Map<string, number>();
  for (const v of prev.variations) for (const x of v.values) if (x.priceCents) prevVal.set(`${v.name.toLowerCase()}|${x.value.toLowerCase()}`, x.priceCents);
  const prevCombo = new Map(prev.combos.filter((c) => c.priceCents != null).map((c) => [c.keys.join("|").toLowerCase(), c.priceCents!]));
  const variations = next.variations.map((v) => ({
    ...v,
    values: v.values.map((x) => {
      const p = prevVal.get(`${v.name.toLowerCase()}|${x.value.toLowerCase()}`);
      return p ? { ...x, price: p / 100 } : x;
    }),
  }));
  const combos = next.combos.map((c) => {
    const p = prevCombo.get(c.keys.join("|").toLowerCase());
    return p && c.enabled !== false ? { ...c, price: p / 100 } : c;
  });
  // Yeni modelde olmayan ama eski fiyati olan acik kombinasyonlar
  const have = new Set(combos.map((c) => c.keys.join("|").toLowerCase()));
  for (const [k, p] of prevCombo) {
    if (have.has(k)) continue;
    const keys = prev.combos.find((c) => c.keys.join("|").toLowerCase() === k)!.keys;
    if (keys.length === next.variations.length && keys.every((key, i) => next.variations[i].values.some((x) => x.value.toLowerCase() === key.toLowerCase()))) combos.push({ keys, price: p / 100 });
  }
  return { variations, priceMode: prev.priceMode ?? next.priceMode, combos };
}

/** Kayitli catalogModels JSON -> [{ id, label }] */
export function parseProfileModels(raw: string | null | undefined): { id: string; label: string }[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v)
      ? v.flatMap((x) => (x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? [{ id: (x as { id: string }).id, label: String((x as { label?: unknown }).label ?? "").slice(0, STYLE_LABEL_MAX) }] : []))
      : [];
  } catch {
    return [];
  }
}

/** Profilin model kimlikleri (ana model once): catalogModels, yoksa catalogStyle. */
export function profileModelIds(p: { catalogStyle: string | null; catalogModels?: string | null }): string[] {
  const list = parseProfileModels(p.catalogModels).map((m) => m.id);
  return list.length ? list : p.catalogStyle ? [p.catalogStyle] : [];
}

/** JSON kimlik dizisi (bozuksa bos). */
export function parseIdList(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}
