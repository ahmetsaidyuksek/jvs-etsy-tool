// Varyasyon modelinin okunmasi/yazilmasi ve grup/anahtar yardimcilari. Saf.
import {
  GROUP_SEP,
  MAX_VARIATIONS,
  type ComboOverride,
  type GroupPrice,
  type PriceMode,
  type Shade,
  type Variation,
  type VariationModel,
  type VariationValue,
} from "./types";

/** Anahtar ayraci (kombinasyon anahtarlari icin). */
export const KEY_SEP = "\u0001";
export const comboKey = (keys: readonly string[]): string => keys.join(KEY_SEP);

/** "Short Sleeve / S" -> "Short Sleeve". Ayrac yoksa grup yok (null). */
export function groupOf(value: string): string | null {
  const i = value.indexOf(GROUP_SEP);
  if (i < 0) return null;
  const group = value.slice(0, i).trim();
  return group || null;
}

/** Benzersiz gruplar (ilk gorunme sirasiyla). */
export function listGroups(values: readonly { value: string }[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    const g = groupOf(v.value);
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

/** Grup -> o gruptaki degerler (sirayla). Grupsuz degerler "" anahtarinda toplanir. */
export function valuesByGroup<T extends { value: string }>(values: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const v of values) {
    const g = groupOf(v.value) ?? "";
    out.set(g, [...(out.get(g) ?? []), v]);
  }
  return out;
}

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

export function parseGroupPrices(v: unknown): GroupPrice[] {
  const out: GroupPrice[] = [];
  for (const o of asObjects(v)) {
    if (typeof o.group !== "string" || !o.group.trim()) continue;
    const group = o.group.trim();
    if (out.some((g) => g.group === group)) continue;
    const price = posCentsOrNull(o.priceCents);
    const cost = centsOrNull(o.costCents);
    if (price == null && cost == null) continue;
    out.push({ group, priceCents: price, costCents: cost });
  }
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
  let colorSeen = false;
  for (const o of asObjects(r.variations).slice(0, MAX_VARIATIONS)) {
    if (typeof o.name !== "string") continue;
    const isColor = o.isColor === true && !colorSeen;
    if (isColor) colorSeen = true;
    const values = asObjects(o.values)
      .map((x) => parseValue(x, isColor))
      .filter((x): x is VariationValue => x !== null);
    variations.push({ name: o.name, isColor, values, groupPrices: parseGroupPrices(o.groupPrices) });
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
  return { variations, priceMode: parsePriceMode(r.priceMode), combos };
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
      groupPrices: v.groupPrices,
    })),
    combos: m.combos.map((c) => ({
      keys: c.keys,
      priceCents: c.priceCents,
      costCents: c.costCents,
      ...(c.enabled === false ? { enabled: false } : {}),
    })),
  });
}

/** Yalnizca var olan degerlere/gruplara ait kombinasyon ve grup ayarlarini tutar (silinen/yeniden adlandirilan degerler icin). */
export function sanitizeModel(m: VariationModel): VariationModel {
  const variations = m.variations.map((v) => {
    const present = new Set(listGroups(v.values));
    return { ...v, groupPrices: parseGroupPrices(v.groupPrices).filter((g) => present.has(g.group)) };
  });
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
