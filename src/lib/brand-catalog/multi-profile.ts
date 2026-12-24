// Cok modelli (ya da tek modelli) profil varyasyonlari: SAF.
//  - 1 model: Size x Color; 2+ model: Style x Size x Color (Etsy 3 varyasyon).
//  - Bedenler ve renkler tum modellerin birlesimi (renkler A-Z); bir modelde olmayan beden/renk ve modelin beden x renk
//    tablosunda kapali olanlar kombinasyonda KAPATILIR (enabled:false).
//  - Maliyet: modelin beden maliyeti + genel maliyetler (Ayarlar). Tek modelde beden degerine, cok modelde kombinasyona yazilir.
import { VARIATION_OPTIONS_MAX } from "@/lib/etsy/limits";
import { MAX_PRODUCTS } from "@/lib/etsy/limits";
import { etsyColorName } from "./catalog";
import { comboKey, sortColors } from "./model-core";
import { shortSize, sizeRank, sizesUpTo } from "./sizes";
import type { CatalogShade, CatalogStyle } from "./types";
import {combinationKey,flexibleCombinations,flexibleCap,type FlexibleAxis} from "./product-spec";

export { SIZE_LADDER, isYouthSize, shortSize, sizeRank, sizesUpTo } from "./sizes";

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
  /** 400 sinirina sigmadigi icin alinmayan renkler (en az modelde olanlar once dusulur) */
  droppedColors: string[];
  /** Bu stil x beden sayisiyla sigan en fazla renk */
  colorLimit: number;
  /** Uygulanan en buyuk beden (yoksa null) */
  maxSize: string | null;
  /** Cok modelde: birlesik (Size = "T-shirt / S") ya da ayri (Style x Size) */
  layout: BuildLayout;
  flexibleAxes?:FlexibleAxis[];
};

/** Profil kurulum secenekleri: en buyuk beden (cocuk bedenlerine uygulanmaz) ve toplam varyasyon siniri. */
export type BuildLayout = "combined" | "split";
export type BuildOptions = { maxSize?: string | null; cap?: number; layout?: BuildLayout };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Varsayilan Style etiketi: modelin turu, yoksa kodu/adi (Etsy degeri <= 20 karakter). */
export const defaultStyleLabel = (s: CatalogStyle): string => {
  const base = (s.kind || s.style || s.name).trim();
  // Cocuk modelleri yetiskinle ayni profile girince etiketler cakismasin: "Youth T-shirt"
  // Cocuk / bebek modelleri yetiskinle ayni profile girince etiketler cakismasin: "Youth Tee", "Baby Tee"
  const prefix = s.ageGroup === "youth" ? "Youth" : s.ageGroup === "baby" ? "Baby" : "";
  const youth = !!prefix && !new RegExp(`^${prefix}\\b`, "i").test(base);
  // Birlesik duzende "Etiket / 2XL" 20 karaktere sigsin diye cocukta kisa turler
  const compact: Record<string, string> = { "t-shirt": "Tee", "long sleeve": "LS Tee", sweatshirt: "Sweat" };
  return (youth ? `${prefix} ${compact[base.toLowerCase()] ?? base}` : base).slice(0, STYLE_LABEL_MAX);
};

function buildFlexibleProfile(models:readonly BuildModel[],extraCost:number):{input:VariationsInput;report:BuildReport;baseCost?:number|null} {
  const first=models.find(m=>m.style.productSpec)!;
  const spec=first.style.productSpec!;
  const cap=flexibleCap(spec.axes.length);
  const keys=flexibleCombinations(spec.axes);
  const edits=new Map(spec.combinations.map(c=>[combinationKey(c.keys),c]));
  const combos:VariationsInput["combos"]=spec.combinations.map(c=>({keys:c.keys,...(c.cost!==null?{cost:round2(c.cost+extraCost)}:{}),...(c.enabled?{}:{enabled:false})}));
  const variations:VariationsInput["variations"]=spec.axes.map(a=>{
    const lookup=new Map(first.colors.map(c=>[c.name.toLowerCase(),c.shade]));
    const isColor=a.name.toLowerCase()==="color"&&a.values.every(v=>lookup.has(v.toLowerCase()));
    return {name:a.name,isColor,values:a.values.map(value=>({value,...(isColor?{shade:lookup.get(value.toLowerCase())!}:{})}))};
  });
  const enabled=keys.filter(k=>edits.get(combinationKey(k))?.enabled!==false).length;
  const errors=models.length!==1?["flexibleSingle"]:enabled===0?["noneEnabled"]:[];
  const baseCost=spec.baseCost===null&&!extraCost?null:round2((spec.baseCost??0)+extraCost);
  const warnings=keys.some(k=>edits.get(combinationKey(k))?.enabled!==false && edits.get(combinationKey(k))?.cost==null&&spec.baseCost===null)?["noCosts"]:[];
  return {input:{variations,priceMode:"none",combos},baseCost,report:{
    sizes:[],colors:[],gaps:[{label:first.style.name,missingSizes:[],missingColors:[],closed:keys.length-enabled}],products:keys.length,enabled,cap,errors,warnings,droppedColors:[],colorLimit:0,maxSize:null,layout:"split",flexibleAxes:spec.axes
  }};
}
export function buildModelsVariations(models: readonly BuildModel[], extraCost: number, opts: BuildOptions = {}): { input: VariationsInput; report: BuildReport; baseCost?:number|null } {
  if(models.some(m=>m.style.productSpec))return buildFlexibleProfile(models,extraCost);
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxSize = opts.maxSize && sizeRank(opts.maxSize) !== null ? opts.maxSize : null;
  const multi = models.length > 1;
  // Cok modelde varsayilan BIRLESIK duzen: tek "Size" varyasyonu "T-shirt / S" (yalnizca modelin kendi bedenleri) x Color.
  // "split": Style x Size x Color (bedenler birlesimi; olmayanlar kapali).
  const combined = multi && opts.layout !== "split";
  // Toplam varyasyon siniri: her duzende 400
  const cap = opts.cap ?? MAX_PRODUCTS;
  /** Modelin bu profilde kullanilan bedenleri (en buyuk beden siniri) */
  const modelSizes = (m: BuildModel) => sizesUpTo(m.style.sizes, maxSize);
  const labels = models.map((m) => m.label.trim().slice(0, STYLE_LABEL_MAX));

  // Beden yuvalari: birlesikte (model, beden, "Etiket / KISA"); ayri duzende bedenler birlesimi
  type Slot = { mi: number; size: string; value: string };
  const slots: Slot[] = [];
  const sizes: string[] = [];
  if (combined) {
    models.forEach((m, mi) => {
      for (const sz of modelSizes(m)) slots.push({ mi, size: sz, value: `${labels[mi]} / ${shortSize(sz, labels[mi])}` });
    });
    for (const sl of slots) sizes.push(sl.value);
  } else {
    for (const m of models) for (const sz of modelSizes(m)) if (!sizes.includes(sz)) sizes.push(sz);
  }

  /** Model bu beden-rengi sunuyor mu? */
  const offers = (m: BuildModel, size: string, c: ModelColor) => {
    if (!modelSizes(m).includes(size)) return false;
    const own = m.colors.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
    if (!own) return false;
    return !(m.style.unavailable ?? []).includes(comboKey(size, own.id));
  };

  // Renkler: birlesim; ayni ad (buyuk/kucuk harf) tek renk. Toplam urun sinira sigacak kadar renk alinir:
  // en cok modelde (ve en cok bedende) uretilen renkler once. Secilenler A-Z siralanir.
  const byName = new Map<string, ModelColor>();
  for (const m of models) for (const c of m.colors) if (!byName.has(c.name.toLowerCase())) byName.set(c.name.toLowerCase(), c);
  const perColor = combined ? slots.length : (multi ? models.length : 1) * sizes.length;
  const colorLimit = Math.min(VARIATION_OPTIONS_MAX, Math.floor(cap / Math.max(1, perColor)));
  const scored = [...byName.values()].map((c) => {
    let modelsWith = 0;
    let combosWith = 0;
    for (const m of models) {
      const n = modelSizes(m).filter((sz) => offers(m, sz, c)).length;
      if (n > 0) modelsWith++;
      combosWith += n;
    }
    return { c, modelsWith, combosWith };
  });
  scored.sort((x, y) => y.modelsWith - x.modelsWith || y.combosWith - x.combosWith || x.c.name.localeCompare(y.c.name, "en"));
  const offered = scored.filter((x) => x.combosWith > 0);
  const kept = offered.slice(0, colorLimit);
  const droppedColors = [...offered.slice(colorLimit), ...scored.filter((x) => x.combosWith === 0)].map((x) => x.c.name);
  const colors = sortColors(
    kept.map((x) => x.c),
    "alpha",
  );
  const colorValue = (c: ModelColor) => etsyColorName(c.name);

  if (multi && new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) errors.push("dupLabels");
  if (multi && labels.some((l) => !l)) errors.push("emptyLabel");
  if (combined && slots.some((sl) => sl.value.length > STYLE_LABEL_MAX)) errors.push("valueTooLong");
  if (sizes.length === 0) errors.push("noSizes");
  if (colors.length === 0) errors.push(byName.size ? "tooManyProducts" : "noColors");
  if (sizes.length > VARIATION_OPTIONS_MAX) errors.push("tooManySizes");
  if (droppedColors.length && colors.length) warnings.push("colorsDropped");
  const costOf = (m: BuildModel, size: string): number | null => {
    const base = m.style.costs?.[size];
    if (base === undefined && !extraCost) return null;
    return round2((base ?? 0) + extraCost);
  };

  const combos: VariationsInput["combos"] = [];
  let enabled = 0;
  const gaps: ModelGap[] = models.map((m, i) => ({
    label: labels[i] || m.style.name,
    missingSizes: combined ? [] : sizes.filter((sz) => !modelSizes(m).includes(sz)),
    missingColors: colors.filter((c) => !m.colors.some((x) => x.name.toLowerCase() === c.name.toLowerCase())).map((c) => c.name),
    closed: 0,
  }));

  if (combined) {
    for (const sl of slots)
      for (const c of colors) {
        if (offers(models[sl.mi], sl.size, c)) enabled++;
        else {
          combos.push({ keys: [sl.value, colorValue(c)], enabled: false });
          gaps[sl.mi].closed++;
        }
      }
  } else if (multi) {
    models.forEach((m, i) => {
      for (const sz of sizes)
        for (const c of colors) {
          const keys = [labels[i], sz, colorValue(c)];
          if (!offers(m, sz, c)) {
            combos.push({ keys, enabled: false });
            gaps[i].closed++;
          } else {
            enabled++;
            const cost = costOf(m, sz);
            if (cost !== null) combos.push({ keys, cost });
          }
        }
    });
  } else if (models.length === 1) {
    const m = models[0];
    for (const sz of sizes)
      for (const c of colors) {
        if (offers(m, sz, c)) enabled++;
        else {
          combos.push({ keys: [sz, colorValue(c)], enabled: false });
          gaps[0].closed++;
        }
      }
  }

  const sizeVar = {
    name: "Size",
    isColor: false,
    values: combined
      ? slots.map((sl) => ({ value: sl.value, cost: costOf(models[sl.mi], sl.size) }))
      : sizes.map((sz) => ({ value: sz, ...(!multi && models[0] ? { cost: costOf(models[0], sz) } : {}) })),
  };
  const colorVar = { name: "Color", isColor: true, values: colors.map((c) => ({ value: colorValue(c), shade: c.shade })) };
  const variations = multi && !combined ? [{ name: "Style", isColor: false, values: labels.map((l) => ({ value: l })) }, sizeVar, colorVar] : [sizeVar, colorVar];

  const products = variations.reduce((n, v) => n * Math.max(1, v.values.length), 1);
  if (products > cap && !errors.includes("tooManyProducts")) errors.push("tooManyProducts");
  if (enabled === 0 && sizes.length && colors.length) errors.push("noneEnabled");
  if (models.some((m) => m.colors.length === 0)) warnings.push("modelNoColors");
  if (models.some((m) => !m.style.costs || Object.keys(m.style.costs).length === 0)) warnings.push("noCosts");

  return {
    input: { variations, priceMode: "none", combos },
    report: { sizes, colors: colors.map((c) => c.name), gaps, products, enabled, cap, errors, warnings, droppedColors, colorLimit, maxSize, layout: combined ? "combined" : "split" },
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
  const comboPriceKey=(keys:readonly string[])=>JSON.stringify(keys.map(k=>k.toLowerCase()));
  const prevCombo = new Map(prev.combos.filter((c) => c.priceCents != null).map((c) => [comboPriceKey(c.keys), c.priceCents!]));
  const variations = next.variations.map((v) => ({
    ...v,
    values: v.values.map((x) => {
      const p = prevVal.get(`${v.name.toLowerCase()}|${x.value.toLowerCase()}`);
      return p ? { ...x, price: p / 100 } : x;
    }),
  }));
  const combos = next.combos.map((c) => {
    const p = prevCombo.get(comboPriceKey(c.keys));
    return p && c.enabled !== false ? { ...c, price: p / 100 } : c;
  });
  // Yeni modelde olmayan ama eski fiyati olan acik kombinasyonlar
  const have = new Set(combos.map((c) => comboPriceKey(c.keys)));
  for (const [k, p] of prevCombo) {
    if (have.has(k)) continue;
    const keys = prev.combos.find((c) => comboPriceKey(c.keys) === k)!.keys;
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
