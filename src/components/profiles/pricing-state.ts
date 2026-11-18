// Profil fiyat formu durumu: saf yardimcilar (React yok). Form metinleri (dolar string) <-> ProfileInput / matris hesabi.
import type { PriceMatrixEntry, PriceVaryOn } from "@/lib/listing-types";
import { effectiveCell, enabledCount, resolvePriceVaryOn } from "@/lib/profiles/matrix";
import {
  listSizeGroups,
  sizeGroupOf,
  type CellOverride,
  type ProfileDTO,
  type ProfileInput,
  type Shade,
} from "@/lib/profiles/types";
import type { TemplateListingData } from "@/lib/templates/listing-template";
import { centsOf, dollars, num } from "./money";

export type PricingSizeRow = { key: string; value: string; price: string; cost: string };
export type PricingColorRow = { key: string; value: string; price: string; cost: string };
export type CellState = { price: string; cost: string; /** true = kombinasyon sunulmaz */ off?: boolean };
/** Anahtar: `${bedenKey}|${renkKey}` */
export type CellMap = Record<string, CellState>;
export type GroupPriceState = { price: string; cost: string };
/** Anahtar: grup adi ("Short Sleeve") */
export type GroupPriceMap = Record<string, GroupPriceState>;

export type PricingState = {
  mode: PriceVaryOn;
  basePrice: string;
  baseCost: string;
  buyerShipping?: string;
  sizes: PricingSizeRow[];
  colors: PricingColorRow[];
  groups: GroupPriceMap;
  cells: CellMap;
};

export const cellId = (sizeKey: string, colorKey: string) => `${sizeKey}|${colorKey}`;

const filled = (s: string | undefined) => (s ?? "").trim() !== "";

// --- DTO -> form ---------------------------------------------------------------------------

export function initialPriceMode(p: ProfileDTO | null): PriceVaryOn {
  // Yeni profil: "Beden ve renge gore" (her kombinasyona fiyat girilebilir); mevcut profil kayitli/cikarilan kipi korur
  return p ? (p.priceVaryOn ?? resolvePriceVaryOn(p)) : "both";
}

export function groupsFromDTO(list: ProfileDTO["sizeGroupPrices"] | undefined): GroupPriceMap {
  const out: GroupPriceMap = {};
  for (const g of list ?? []) out[g.group] = { price: dollars(g.priceCents), cost: dollars(g.costCents) };
  return out;
}

export function cellsFromDTO(
  overrides: readonly CellOverride[] | undefined,
  sizes: readonly { key: string; value: string }[],
  colors: readonly { key: string; value: string }[],
): CellMap {
  const cells: CellMap = {};
  for (const o of overrides ?? []) {
    const s = sizes.find((x) => x.value === o.size);
    const c = colors.find((x) => x.value === o.color);
    if (!s || !c) continue;
    const cell: CellState = { price: dollars(o.priceCents), cost: dollars(o.costCents) };
    if (o.enabled === false) cell.off = true;
    cells[cellId(s.key, c.key)] = cell;
  }
  return cells;
}

// --- form -> ProfileInput ------------------------------------------------------------------

type Named<T> = T & { value: string };

/** Yalnizca bedenlerde gercekten var olan gruplarin fiyatlari; bos satirlar atilir. Fiyatlar DOLAR (zod semasi). */
export function buildSizeGroupsInput(
  sizes: readonly Named<{ key: string }>[],
  groups: GroupPriceMap,
): NonNullable<ProfileInput["sizeGroups"]> {
  const out: NonNullable<ProfileInput["sizeGroups"]> = [];
  for (const g of listSizeGroups(sizes.map((s) => ({ value: s.value.trim() })))) {
    const st = groups[g];
    if (!st || (!filled(st.price) && !filled(st.cost))) continue;
    out.push({ group: g, price: num(st.price), cost: num(st.cost) });
  }
  return out;
}

/** Hucre ayarlari: fiyat/maliyet/devre disi bilgisi olanlar. Etkin hucrelerde `enabled` anahtari yoktur. */
export function buildCellsInput(
  sizes: readonly Named<{ key: string }>[],
  colors: readonly Named<{ key: string }>[],
  cells: CellMap,
): NonNullable<ProfileInput["cells"]> {
  const out: NonNullable<ProfileInput["cells"]> = [];
  for (const s of sizes) {
    for (const c of colors) {
      const cell = cells[cellId(s.key, c.key)];
      if (!cell || (!filled(cell.price) && !filled(cell.cost) && !cell.off)) continue;
      out.push({
        size: s.value.trim(),
        color: c.value.trim(),
        price: num(cell.price),
        cost: num(cell.cost),
        ...(cell.off ? { enabled: false } : {}),
      });
    }
  }
  return out;
}

export function buildColorsInput(
  colors: readonly { value: string; shade: Shade; price: string; cost: string }[],
): NonNullable<ProfileInput["colors"]> {
  return colors.map((c) => ({ value: c.value, shade: c.shade, price: num(c.price), cost: num(c.cost) }));
}

// --- Matris hesabi -------------------------------------------------------------------------

export function namedSizesOf<T extends { value: string }>(sizes: readonly T[]): T[] {
  return sizes.filter((s) => s.value.trim());
}

/** Form durumundan hucre ayarlari (cent). Yalnizca adi dolu beden/renkler. */
export function buildCellOverrides(state: PricingState): CellOverride[] {
  const out: CellOverride[] = [];
  for (const s of namedSizesOf(state.sizes)) {
    for (const c of namedSizesOf(state.colors)) {
      const cell = state.cells[cellId(s.key, c.key)];
      if (!cell) continue;
      const price = centsOf(cell.price);
      const cost = centsOf(cell.cost);
      if (price == null && cost == null && !cell.off) continue;
      const o: CellOverride = { size: s.value.trim(), color: c.value.trim(), priceCents: price != null && price > 0 ? price : null, costCents: cost };
      if (cell.off) o.enabled = false;
      out.push(o);
    }
  }
  return out;
}

export function toMatrixProfile(state: PricingState, withCells = true) {
  const sizes = namedSizesOf(state.sizes).map((s) => {
    const p = centsOf(s.price);
    return { value: s.value.trim(), priceCents: p != null && p > 0 ? p : null, costCents: centsOf(s.cost) };
  });
  const colors = namedSizesOf(state.colors).map((c) => {
    const p = centsOf(c.price);
    return { value: c.value.trim(), priceCents: p != null && p > 0 ? p : null, costCents: centsOf(c.cost) };
  });
  const groupPrices = Object.entries(state.groups).map(([group, g]) => {
    const p = centsOf(g.price);
    return { group, priceCents: p != null && p > 0 ? p : null, costCents: centsOf(g.cost) };
  });
  return {
    price: centsOf(state.basePrice) ?? 0,
    baseCostCents: centsOf(state.baseCost),
    buyerShippingCents: centsOf(state.buyerShipping ?? ""),
    sizes,
    colors,
    cellOverrides: withCells ? buildCellOverrides(state) : [],
    priceVaryOn: state.mode,
    sizeGroupPrices: groupPrices,
  };
}

export type CellCalc = {
  /** Hucreye ozel deger yokken beklenen (placeholder) degerler */
  defPrice: number;
  defCost: number | null;
  priceCents: number;
  costCents: number | null;
  enabled: boolean;
};

/** id (bedenKey|renkKey) -> etkin degerler; yalnizca adi dolu beden x renk. */
export function computeCellValues(state: PricingState): Record<string, CellCalc> {
  const withCells = toMatrixProfile(state, true);
  const noCells = { ...withCells, cellOverrides: [] as CellOverride[] };
  const out: Record<string, CellCalc> = {};
  for (const s of namedSizesOf(state.sizes)) {
    for (const c of namedSizesOf(state.colors)) {
      const a = effectiveCell(withCells, s.value.trim(), c.value.trim());
      const d = effectiveCell(noCells, s.value.trim(), c.value.trim());
      out[cellId(s.key, c.key)] = {
        defPrice: d.priceCents,
        defCost: d.costCents,
        priceCents: a.priceCents,
        costCents: a.costCents,
        enabled: a.enabled,
      };
    }
  }
  return out;
}

/** Hazirlik listesi icin: etkin hucrelerin fiyatlari (tek eksenli profillerde bos olan eksen atlanir). */
export function effectivePricesCents(state: PricingState): number[] {
  const profile = toMatrixProfile(state);
  const sizes = profile.sizes.length > 0 ? profile.sizes.map((s) => s.value) : [""];
  const colors = profile.colors.length > 0 ? profile.colors.map((c) => c.value) : [""];
  const out: number[] = [];
  for (const s of sizes) {
    for (const c of colors) {
      const cell = effectiveCell(profile, s, c);
      if (cell.enabled) out.push(cell.priceCents);
    }
  }
  return out;
}

/** Sablon onizlemesi icin: profilin beden/renk/hucre ayarlarindan ilan benzeri veri (kapali hucreler matriste enabled:false). */
export function templatePreviewData(state: PricingState, sizeName: string, colorName: string, title: string): TemplateListingData {
  const profile = toMatrixProfile(state);
  const variations = [
    ...profile.sizes.map((s) => ({ propertyName: sizeName, value: s.value, isEnabled: true })),
    ...profile.colors.map((c) => ({ propertyName: colorName, value: c.value, isEnabled: true })),
  ];
  const priceMatrix: PriceMatrixEntry[] = [];
  const sizes = profile.sizes.length > 0 ? profile.sizes.map((s) => s.value) : [""];
  const colors = profile.colors.length > 0 ? profile.colors.map((c) => c.value) : [""];
  for (const s of sizes) {
    for (const c of colors) {
      const cell = effectiveCell(profile, s, c);
      const keys = [s, c].filter((k) => k !== "");
      if (keys.length === 0) continue;
      priceMatrix.push({ keys, priceCents: cell.priceCents, ...(cell.enabled ? {} : { enabled: false as const }) });
    }
  }
  // Taslak ilanin taban fiyati = en dusuk etkin kombinasyon fiyati (build-listing ile ayni)
  const on = priceMatrix.filter((e) => e.enabled !== false).map((e) => e.priceCents);
  return { title, price: on.length > 0 ? Math.min(...on) : profile.price, variations, priceMatrix };
}

export type ValuePair = { priceCents: number; costCents: number | null };

/** Beden grubunun kendi (grup > baz) degeri. */
export function groupValues(state: PricingState, group: string): ValuePair {
  const g = state.groups[group];
  const p = g ? centsOf(g.price) : null;
  const c = g ? centsOf(g.cost) : null;
  return { priceCents: p != null && p > 0 ? p : (centsOf(state.basePrice) ?? 0), costCents: c ?? centsOf(state.baseCost) };
}

/** Bedenin beden-kipi degeri (beden > grup > baz). */
export function sizeValues(state: PricingState, size: PricingSizeRow): ValuePair {
  const profile = toMatrixProfile({ ...state, mode: "size" });
  const v = effectiveCell(profile, size.value.trim(), "");
  return { priceCents: v.priceCents, costCents: v.costCents };
}

/** Rengin renk-kipi degeri (renk > baz). */
export function colorValues(state: PricingState, color: PricingColorRow): ValuePair {
  const profile = toMatrixProfile({ ...state, mode: "color" });
  const v = effectiveCell(profile, "", color.value.trim());
  return { priceCents: v.priceCents, costCents: v.costCents };
}

/** Aktif kipin kullanmadigi ama saklanan fiyat/maliyet girdileri (kipler arasi gecis veri silmez). */
export function hiddenOverrideCount(state: PricingState): number {
  const sizes = namedSizesOf(state.sizes);
  const colors = namedSizesOf(state.colors);
  const sizeN = sizes.filter((s) => filled(s.price) || filled(s.cost)).length;
  const colorN = colors.filter((c) => filled(c.price) || filled(c.cost)).length;
  const present = new Set(listSizeGroups(sizes.map((s) => ({ value: s.value.trim() }))));
  const groupN = Object.entries(state.groups).filter(([g, v]) => present.has(g) && (filled(v.price) || filled(v.cost))).length;
  const sizeKeys = new Set(sizes.map((s) => s.key));
  const colorKeys = new Set(colors.map((c) => c.key));
  const cellN = Object.entries(state.cells).filter(([id, v]) => {
    const [sk, ck] = id.split("|");
    return sizeKeys.has(sk) && colorKeys.has(ck) && (filled(v.price) || filled(v.cost));
  }).length;
  switch (state.mode) {
    case "none":
      return sizeN + colorN + groupN + cellN;
    case "size":
      return colorN + cellN;
    case "color":
      return sizeN + groupN + cellN;
    default:
      return 0;
  }
}

// --- Etkin/devre disi -----------------------------------------------------------------------

/** Hucreleri devre disi (off) yapar / etkinlestirir; bos kalan hucre kayitlari silinir. Yeni nesne dondurur. */
export function setCellsOff(cells: CellMap, ids: readonly string[], off: boolean): CellMap {
  const next: CellMap = { ...cells };
  for (const id of ids) {
    const cur = next[id] ?? { price: "", cost: "" };
    if (off) {
      next[id] = { ...cur, off: true };
      continue;
    }
    const { off: _off, ...rest } = cur;
    void _off;
    if (!filled(rest.price) && !filled(rest.cost)) delete next[id];
    else next[id] = rest;
  }
  return next;
}

export function isCellOff(cells: CellMap, id: string): boolean {
  return cells[id]?.off === true;
}

/** "N etkin / M kombinasyon" sayilari (matrix.ts enabledCount ile ayni kural). */
export function comboCounts(state: Pick<PricingState, "sizes" | "colors" | "cells">): { enabled: number; total: number } {
  const sizes = namedSizesOf(state.sizes).map((s) => ({ value: s.value.trim(), key: s.key }));
  const colors = namedSizesOf(state.colors).map((c) => ({ value: c.value.trim(), key: c.key }));
  const overrides = buildCellOverrides({ ...state, mode: "none", basePrice: "", baseCost: "", groups: {} });
  const enabled = enabledCount(sizes, colors, overrides);
  return { enabled, total: Math.max(sizes.length, 1) * Math.max(colors.length, 1) };
}

// --- Kapsam (toplu araclar) -----------------------------------------------------------------

export const SCOPE_ALL = "__all__";
export const SCOPE_GROUP_PREFIX = "g:";

/** Kapsam degeri: tumu, "g:<grup>" (gruptaki tum bedenler) veya tek beden anahtari. */
export function sizesInScope<T extends { key: string; value: string }>(sizes: readonly T[], scope: string): T[] {
  if (scope === SCOPE_ALL) return [...sizes];
  if (scope.startsWith(SCOPE_GROUP_PREFIX)) {
    const g = scope.slice(SCOPE_GROUP_PREFIX.length);
    return sizes.filter((s) => sizeGroupOf(s.value.trim()) === g);
  }
  return sizes.filter((s) => s.key === scope);
}

/** Beden listesi, ardisik olarak ayni gruptaki bedenleri birlestiren satir parcalarina ayrilir (grupsuz = group null). */
export function runsOfSizes<T extends { value: string }>(sizes: readonly T[]): { group: string | null; sizes: T[] }[] {
  const out: { group: string | null; sizes: T[] }[] = [];
  for (const s of sizes) {
    const g = sizeGroupOf(s.value.trim());
    const last = out[out.length - 1];
    if (last && g != null && last.group === g) last.sizes.push(s);
    else out.push({ group: g, sizes: [s] });
  }
  return out;
}
