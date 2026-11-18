// Ilan matrisi <-> birlesik fiyat tablosu modeli: saf yardimcilar (React yok). Fiyatlar SENT, gosterim dolar metni.
// Ilan yalnizca kombinasyon bazli fiyat tutar; baslik girdileri (tumu / grup / satir / sutun) etkilenen tum kombinasyonlara yazar.
import { dollars } from "@/components/profiles/money";
import {
  editableFlagsFor,
  groupRowsOf,
  utCellKey,
  type EditableFlags,
  type HeaderTarget,
  type UTCell,
  type UTColumn,
  type UTGroup,
  type UTHeaderField,
} from "@/components/pricing/unified-price-model";
import type { PriceMatrixEntry, PriceVaryOn } from "@/lib/listing-types";
import { sizeGroupOf } from "@/lib/profiles/types";
import {
  allPrice,
  colorPrice,
  comboKey,
  setAll,
  setCell,
  setColor,
  setEnabled,
  setSizes,
  sizePrice,
  sizesPrice,
  type PricingAxes,
} from "./listing-pricing-state";

export const MIXED = "karışık";
export const sizeKeyOf = (i: number) => `s${i}`;
export const colorKeyOf = (i: number) => `c${i}`;

function indexOfKey(key: string, prefix: string): number {
  if (!key.startsWith(prefix)) return -1;
  const n = Number(key.slice(prefix.length));
  return Number.isInteger(n) ? n : -1;
}

export type ListingTableModel = {
  groups: UTGroup[];
  columns: UTColumn[];
  cells: Record<string, UTCell>;
  allField: UTHeaderField;
  groupFields: Record<string, UTHeaderField>;
  rowFields: Record<string, UTHeaderField>;
  colFields: Record<string, UTHeaderField>;
  editable: EditableFlags;
};

const field = (cents: number | null): UTHeaderField => ({
  price: cents == null ? "" : dollars(cents),
  cost: "",
  pricePh: MIXED,
  costPh: "",
});

/** Beden degerleri (tum, gizli dahil) icinde bu model grubuna ait olanlar. */
export function sizesOfGroup(axes: PricingAxes, group: string): string[] {
  return axes.sizes.filter((s) => sizeGroupOf(s) === group);
}

/**
 * Tablo modeli. Devre disi (isEnabled=false) degerler tabloda gosterilmez; ama baslik girdileri/yazma
 * tum matrisi kapsar (kip tutarliligi gizli degerleri de kapsar). Satir/sutun anahtarlari eksen sirasi: s0.., c0..
 */
export function listingTableModel(axes: PricingAxes, mode: PriceVaryOn, matrix: readonly PriceMatrixEntry[]): ListingTableModel {
  const shownSizes = axes.sizes.map((v, i) => ({ key: sizeKeyOf(i), value: v })).filter((s) => !axes.offSizes.has(s.value));
  const shownColors = axes.colors.map((v, i) => ({ key: colorKeyOf(i), label: v })).filter((c) => !axes.offColors.has(c.label));
  const lookup = new Map(matrix.map((e) => [comboKey(e.keys[0], e.keys[1]), e]));

  const cells: Record<string, UTCell> = {};
  for (const s of shownSizes) {
    for (const c of shownColors) {
      const e = lookup.get(comboKey(s.value, c.label));
      cells[utCellKey(s.key, c.key)] = {
        price: e ? dollars(e.priceCents) : "",
        cost: "",
        pricePh: "",
        costPh: "",
        priceCents: e?.priceCents ?? null,
        costCents: null,
        off: e?.enabled === false,
      };
    }
  }

  const groups = groupRowsOf(shownSizes);
  const groupFields: Record<string, UTHeaderField> = {};
  for (const g of groups) if (g.label != null) groupFields[g.key] = field(sizesPrice(matrix, sizesOfGroup(axes, g.label)));
  const rowFields: Record<string, UTHeaderField> = {};
  for (const s of shownSizes) rowFields[s.key] = field(sizePrice(matrix, s.value));
  const colFields: Record<string, UTHeaderField> = {};
  for (const c of shownColors) colFields[c.key] = field(colorPrice(matrix, c.label));

  return {
    groups,
    columns: shownColors.map((c) => ({ key: c.key, label: c.label })),
    cells,
    allField: field(allPrice(matrix)),
    groupFields,
    rowFields,
    colFields,
    editable: editableFlagsFor(mode),
  };
}

// --- Duzenleme: saf donusumler --------------------------------------------------------------

/** Baslik girdisi: etkilenen tum kombinasyonlara fiyat yazar. */
export function applyHeaderPrice(
  matrix: readonly PriceMatrixEntry[],
  axes: PricingAxes,
  target: HeaderTarget,
  cents: number,
): PriceMatrixEntry[] {
  switch (target.kind) {
    case "all":
      return setAll(matrix, cents);
    case "group":
      return setSizes(matrix, sizesOfGroup(axes, target.key), cents);
    case "row": {
      const s = axes.sizes[indexOfKey(target.key, "s")];
      return s === undefined ? [...matrix] : setSizes(matrix, [s], cents);
    }
    case "col": {
      const c = axes.colors[indexOfKey(target.key, "c")];
      return c === undefined ? [...matrix] : setColor(matrix, c, cents);
    }
  }
}

export function applyCellPrice(
  matrix: readonly PriceMatrixEntry[],
  axes: PricingAxes,
  rowKey: string,
  colKey: string,
  cents: number,
): PriceMatrixEntry[] {
  const s = axes.sizes[indexOfKey(rowKey, "s")];
  const c = axes.colors[indexOfKey(colKey, "c")];
  return s === undefined || c === undefined ? [...matrix] : setCell(matrix, s, c, cents);
}

/** Hucre anahtarlari (`s0|c1`) -> kombinasyonlari ac/kapat. */
export function applyToggle(
  matrix: readonly PriceMatrixEntry[],
  axes: PricingAxes,
  cellKeys: readonly string[],
  enabled: boolean,
): PriceMatrixEntry[] {
  const targets = new Set<string>();
  for (const k of cellKeys) {
    const [rk, ck] = k.split("|");
    const s = axes.sizes[indexOfKey(rk, "s")];
    const c = axes.colors[indexOfKey(ck, "c")];
    if (s !== undefined && c !== undefined) targets.add(comboKey(s, c));
  }
  return setEnabled(matrix, (s, c) => targets.has(comboKey(s, c)), enabled);
}
