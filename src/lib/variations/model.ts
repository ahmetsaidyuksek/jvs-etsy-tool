// Varyasyon modelinin okunmasi/yazilmasi ve anahtar yardimcilari. Saf.
import { parseLegacyGroupPrices, pushDownGroupPrices } from "./legacy-groups";
import {
  MAX_VARIATIONS,
  type ComboOverride,
  type PriceMode,
  type Shade,
  type Variation,
  type VariationModel,
  type VariationValue,
} from "./types";

/** Anahtar ayraci (kombinasyon anahtarlari icin). */
export const KEY_SEP = "\u0001";
export const comboKey = (keys: readonly string[]): string => keys.join(KEY_SEP);

const centsOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
const posCentsOrNull = (v: unknown): number | null => {
  const c = centsOrNull(v);
  return c != null && c > 0 ? c : null;
};

export function parsePriceMode(v: unknown): PriceMode | null {
  if (v === "none" || v === "all") return v;
  if (typeof v === "string") {
    const m = /^variation:(\d+)$/.exec(v);
    if (m && Number(m[1]) < MAX_VARIATIONS) return `variation:${Number(m[1])}`;
  }
  return null;
}

/** "variation:2" -> 2; digerleri -> null. */
export function priceModeIndex(mode: PriceMode | null): number | null {
  if (!mode || !mode.startsWith("variation:")) return null;
  return Number(mode.slice("variation:".length));
}

function asObjects(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)) : [];
}

function parseValue(o: Record<string, unknown>, isColor: boolean): VariationValue | null {
  if (typeof o.value !== "string" || !o.value.trim()) return null;
  const out: VariationValue = { value: o.value };
  if (isColor) out.shade = o.shade === "dark" ? "dark" : "light";
  const price = posCentsOrNull(o.priceCents);
  const cost = centsOrNull(o.costCents);
  if (price != null) out.priceCents = price;
  if (cost != null) out.costCents = cost;
  return out;
}

/** Kayitli JSON'u (variationsJson) modele cevirir; bozuk/bos ise null. */
export function parseVariationModel(json: string | null | undefined): VariationModel | null {
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const variations: Variation[] = [];
  const legacyGroups: ReturnType<typeof parseLegacyGroupPrices>[] = [];
  let colorSeen = false;
  for (const o of asObjects(r.variations).slice(0, MAX_VARIATIONS)) {
    if (typeof o.name !== "string") continue;
    const isColor = o.isColor === true && !colorSeen;
    if (isColor) colorSeen = true;
    const values = asObjects(o.values)
      .map((x) => parseValue(x, isColor))
      .filter((x): x is VariationValue => x !== null);
    variations.push({ name: o.name, isColor, values });
    legacyGroups.push(parseLegacyGroupPrices(o.groupPrices));
  }
  const combos: ComboOverride[] = [];
  for (const o of asObjects(r.combos)) {
    if (!Array.isArray(o.keys) || !o.keys.every((k) => typeof k === "string")) continue;
    const price = posCentsOrNull(o.priceCents);
    const cost = centsOrNull(o.costCents);
    const off = o.enabled === false;
    if (price == null && cost == null && !off) continue;
    const c: ComboOverride = { keys: o.keys as string[], priceCents: price, costCents: cost };
    if (off) c.enabled = false;
    combos.push(c);
  }
  const priceMode = parsePriceMode(r.priceMode);
  // Eski kayitlardaki grup fiyatlari, kip onlari kullaniyorsa deger fiyatina indirilir (etkin fiyatlar degismez)
  const k = priceModeIndex(priceMode);
  return {
    variations: variations.map((v, i) => (priceMode === "all" || k === i ? { ...v, values: pushDownGroupPrices(v.values, legacyGroups[i]) } : v)),
    priceMode,
    combos,
  };
}

/** Modeli saklanacak JSON'a cevirir (surumlu, temiz). */
export function serializeVariationModel(m: VariationModel): string {
  return JSON.stringify({
    version: 1,
    priceMode: m.priceMode,
    variations: m.variations.map((v) => ({
      name: v.name,
      isColor: v.isColor,
      values: v.values.map((x) => ({
        value: x.value,
        ...(v.isColor ? { shade: x.shade ?? "light" } : {}),
        ...(x.priceCents != null ? { priceCents: x.priceCents } : {}),
        ...(x.costCents != null ? { costCents: x.costCents } : {}),
      })),
    })),
    combos: m.combos.map((c) => ({
      keys: c.keys,
      priceCents: c.priceCents,
      costCents: c.costCents,
      ...(c.enabled === false ? { enabled: false } : {}),
    })),
  });
}

/** Yalnizca var olan degerlere ait kombinasyon ayarlarini tutar (silinen/yeniden adlandirilan degerler icin). */
export function sanitizeModel(m: VariationModel): VariationModel {
  const variations = m.variations;
  const sets = variations.map((v) => new Set(v.values.map((x) => x.value)));
  const seen = new Set<string>();
  const combos: ComboOverride[] = [];
  for (const c of m.combos) {
    if (c.keys.length !== variations.length) continue;
    if (!c.keys.every((k, i) => sets[i].has(k))) continue;
    if (c.priceCents == null && c.costCents == null && c.enabled !== false) continue;
    const k = comboKey(c.keys);
    if (seen.has(k)) continue;
    seen.add(k);
    combos.push(c);
  }
  return { ...m, variations, combos };
}

export function colorVariationIndex(variations: readonly Variation[]): number {
  return variations.findIndex((v) => v.isColor);
}

export function shadeOf(v: VariationValue): Shade {
  return v.shade === "dark" ? "dark" : "light";
}
