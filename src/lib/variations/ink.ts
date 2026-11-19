// Murekkep tonu uyumu (renk varyasyonu uzerinden). Saf.
// light = acik murekkepli tasarim -> yalnizca KOYU kiyafetler; dark = koyu murekkep -> yalnizca ACIK kiyafetler; any -> hepsi.
import { colorVariationIndex, priceModeIndex, sanitizeModel, shadeOf } from "./model";
import type { PriceMode, VariationModel } from "./types";

export type InkFilterResult = {
  /** Uyumlu renklere suzulmus model. Renk varyasyonunda hic uyumlu renk kalmadiysa o varyasyon modelden CIKARILIR. */
  model: VariationModel;
  /** Suzulmus renk sayisi (renk varyasyonu yoksa 0) */
  colorCount: number;
  /** Renk varyasyonu var ama murekkebe uyan renk kalmadi */
  noCompatibleColor: boolean;
};

export function isShadeCompatible(shade: "light" | "dark", inkTone: string): boolean {
  if (inkTone === "light") return shade === "dark";
  if (inkTone === "dark") return shade === "light";
  return true;
}

/** i. varyasyonu modelden cikarir: kip dizini ve kombinasyon ayarlari uyarlanir. */
export function dropVariation(model: VariationModel, index: number): VariationModel {
  const variations = model.variations.filter((_, i) => i !== index);
  const k = priceModeIndex(model.priceMode);
  let priceMode: PriceMode | null = model.priceMode;
  if (k !== null) priceMode = k === index ? "none" : k > index ? `variation:${k - 1}` : model.priceMode;
  // Kombinasyon ayarlari cikarilan varyasyonla anlamini yitirir (eski davranis: renk yokken hucre ayarlari uygulanmaz).
  return { variations, priceMode, combos: [] };
}

export function filterByInkTone(model: VariationModel, inkTone: string): InkFilterResult {
  const ci = colorVariationIndex(model.variations);
  if (ci < 0) return { model, colorCount: 0, noCompatibleColor: false };
  const color = model.variations[ci];
  const values = color.values.filter((v) => isShadeCompatible(shadeOf(v), inkTone));
  if (values.length === color.values.length) return { model, colorCount: values.length, noCompatibleColor: false };
  if (values.length === 0) return { model: dropVariation(model, ci), colorCount: 0, noCompatibleColor: color.values.length > 0 };
  const variations = model.variations.map((v, i) => (i === ci ? { ...v, values } : v));
  return { model: sanitizeModel({ ...model, variations }), colorCount: values.length, noCompatibleColor: false };
}
