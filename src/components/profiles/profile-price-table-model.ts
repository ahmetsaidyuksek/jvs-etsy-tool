// Profil durumu <-> birlesik fiyat tablosu modeli: saf yardimcilar (React yok).
// Baslik girdileri ilgili kademeye yazar: tumu -> baz, grup -> grup fiyati, satir -> beden fiyati, sutun -> renk fiyati,
// hucre -> hucre ayari. Etkin deger (hucre > beden > grup > renk > baz; kipe gore) gri yer tutucu olarak gosterilir.
import { effectiveCell } from "@/lib/profiles/matrix";
import { sizeGroupOf } from "@/lib/profiles/types";
import {
  EMPTY_FIELD,
  cellKeysFor,
  editableFlagsFor,
  groupRowsOf,
  utCellKey,
  type EditableFlags,
  type UTCell,
  type UTColumn,
  type UTField,
  type UTGroup,
  type UTHeaderField,
} from "@/components/pricing/unified-price-model";
import { validatePriceCents } from "@/lib/etsy/limits";
import { centsOf, dollars } from "./money";
import {
  cellId,
  groupValues,
  namedSizesOf,
  toMatrixProfile,
  type CellMap,
  type GroupPriceMap,
  type PricingState,
} from "./pricing-state";

const MIXED = "karışık";
export const VIRTUAL_ROW = "__r";
export const VIRTUAL_COL = "__c";

export type ProfileTableModel = {
  groups: UTGroup[];
  columns: UTColumn[];
  cells: Record<string, UTCell>;
  allField: UTHeaderField;
  groupFields: Record<string, UTHeaderField>;
  rowFields: Record<string, UTHeaderField>;
  colFields: Record<string, UTHeaderField>;
  editable: EditableFlags;
  /** Ac/kapat yalniz iki eksen de varken */
  canToggle: boolean;
  /** both modu (iki eksen): baslik girdileri kapsamdaki tum hucrelere yazar (toplu doldurma) */
  headersFill: boolean;
  hasSizes: boolean;
  hasColors: boolean;
};

const pos = (cents: number | null | undefined) => (cents != null && cents > 0 ? dollars(cents) : "");

/** Profil fiyat durumundan tablo modeli. Tek eksenli profilde diger eksen sanal tek satir/sutundur (salt okunur). */
export function profileTableModel(state: PricingState): ProfileTableModel {
  const sizes = namedSizesOf(state.sizes);
  const colors = namedSizesOf(state.colors);
  const hasSizes = sizes.length > 0;
  const hasColors = colors.length > 0;
  const both = hasSizes && hasColors;

  const groups: UTGroup[] = hasSizes
    ? groupRowsOf(sizes)
    : [{ key: `__single:${VIRTUAL_ROW}`, label: null, rows: [{ key: VIRTUAL_ROW, label: "Fiyat", title: "Fiyat" }] }];
  const columns: UTColumn[] = hasColors ? colors.map((c) => ({ key: c.key, label: c.value.trim() })) : [{ key: VIRTUAL_COL, label: "Fiyat" }];

  const flags = editableFlagsFor(state.mode);
  const editable: EditableFlags = {
    all: true,
    group: flags.group && hasSizes,
    row: flags.row && hasSizes,
    col: flags.col && hasColors,
    cell: flags.cell && both,
  };

  const withCells = toMatrixProfile(state, true);
  const noCells = { ...withCells, cellOverrides: [] };
  const sizeList = hasSizes ? sizes : [{ key: VIRTUAL_ROW, value: "" }];
  const colorList = hasColors ? colors : [{ key: VIRTUAL_COL, value: "" }];
  const cells: Record<string, UTCell> = {};
  for (const s of sizeList) {
    for (const c of colorList) {
      const id = cellId(s.key, c.key);
      const sv = s.value.trim();
      const cv = c.value.trim();
      const a = effectiveCell(withCells, sv, cv);
      const own = state.cells[id];
      const cell: UTCell = {
        price: "",
        cost: "",
        pricePh: "",
        costPh: "",
        priceCents: a.priceCents,
        costCents: a.costCents,
        off: both ? a.enabled === false : false,
      };
      if (editable.cell) {
        const d = effectiveCell(noCells, sv, cv);
        cell.price = own?.price ?? "";
        cell.cost = own?.cost ?? "";
        cell.pricePh = pos(d.priceCents);
        cell.costPh = d.costCents == null ? "" : dollars(d.costCents);
      } else {
        // Salt okunur: etkin deger metin olarak gorunur
        cell.price = pos(a.priceCents);
        cell.cost = a.costCents == null ? "" : dollars(a.costCents);
      }
      cells[utCellKey(s.key, c.key)] = cell;
    }
  }

  const baseP = centsOf(state.basePrice);
  const baseC = centsOf(state.baseCost);
  const basePh = pos(baseP) || "baz";
  const baseCostPh = baseC == null ? "baz" : dollars(baseC);

  const groupFields: Record<string, UTHeaderField> = {};
  const rowFields: Record<string, UTHeaderField> = {};
  for (const g of groups) {
    if (g.label != null) {
      const st = state.groups[g.label];
      groupFields[g.key] = { price: st?.price ?? "", cost: st?.cost ?? "", pricePh: basePh, costPh: baseCostPh };
    }
  }
  for (const s of sizes) {
    const grp = sizeGroupOf(s.value.trim());
    const up = grp ? groupValues(state, grp) : { priceCents: baseP ?? 0, costCents: baseC };
    rowFields[s.key] = {
      price: s.price,
      cost: s.cost,
      pricePh: pos(up.priceCents) || "baz",
      costPh: up.costCents == null ? "baz" : dollars(up.costCents),
    };
  }
  const colFields: Record<string, UTHeaderField> = {};
  for (const c of colors) colFields[c.key] = { price: c.price, cost: c.cost, pricePh: basePh, costPh: baseCostPh };

  let allField: UTHeaderField = { ...EMPTY_FIELD, price: state.basePrice, cost: state.baseCost, pricePh: "0.00", costPh: "0.00" };
  if (editable.cell) {
    // both: baslikler kapsamdaki hucrelerin ortak etkin degerini gosterir; farkliysa bos + "karisik"
    const common = (keys: string[]): UTHeaderField => {
      const ps = new Set<number | null>();
      const cs = new Set<number | null>();
      for (const k of keys) {
        ps.add(cells[k].priceCents);
        cs.add(cells[k].costCents);
      }
      const one = (set: Set<number | null>) => (set.size === 1 ? [...set][0] : null);
      const p = one(ps);
      const c = one(cs);
      return { price: pos(p), cost: c == null ? "" : dollars(c), pricePh: MIXED, costPh: MIXED };
    };
    allField = common(cellKeysFor(groups, columns, { kind: "all" }));
    for (const g of groups) {
      if (g.label != null) groupFields[g.key] = common(cellKeysFor(groups, columns, { kind: "group", a: g.key }));
      for (const r of g.rows) rowFields[r.key] = common(cellKeysFor(groups, columns, { kind: "row", a: r.key }));
    }
    for (const c of columns) colFields[c.key] = common(cellKeysFor(groups, columns, { kind: "col", a: c.key }));
  }

  return {
    groups,
    columns,
    cells,
    allField,
    groupFields,
    rowFields,
    colFields,
    editable,
    canToggle: both,
    headersFill: editable.cell,
    hasSizes,
    hasColors,
  };
}

// --- Duzenleme: saf donusumler --------------------------------------------------------------

/** Grup fiyati/maliyeti yazar; ikisi de bossa grup kaydi silinir. Yeni nesne dondurur. */
export function patchGroupField(groups: GroupPriceMap, group: string, field: UTField, value: string): GroupPriceMap {
  const merged = { ...(groups[group] ?? { price: "", cost: "" }), [field]: value };
  const next = { ...groups };
  if (!merged.price.trim() && !merged.cost.trim()) delete next[group];
  else next[group] = merged;
  return next;
}

/** Hucre fiyati/maliyeti yazar; fiyat, maliyet ve devre disi bilgisi kalmazsa kayit silinir. Yeni nesne dondurur. */
export function patchCellField(cells: CellMap, id: string, field: UTField, value: string): CellMap {
  const merged = { ...(cells[id] ?? { price: "", cost: "" }), [field]: value };
  const next = { ...cells };
  if (!merged.price.trim() && !merged.cost.trim() && !merged.off) delete next[id];
  else next[id] = merged;
  return next;
}

/**
 * Toplu doldurma (both modu): alani kapsamdaki TUM hucrelere (devre disi olanlar dahil) hucre ayari olarak yazar.
 * Beden/grup/renk kademelerine dokunmaz. Tek guncelleyici = tek durum degisikligi.
 */
export function fillCellField(cells: CellMap, keys: readonly string[], field: UTField, value: string): CellMap {
  const next: CellMap = { ...cells };
  for (const id of keys) {
    const merged = { ...(next[id] ?? { price: "", cost: "" }), [field]: value };
    if (!merged.price.trim() && !merged.cost.trim() && !merged.off) delete next[id];
    else next[id] = merged;
  }
  return next;
}

/** Doldurma girdisi gecerli mi: bos/gecersiz yok sayilir; fiyat 0.20-50,000, maliyet >= 0. */
export function fillValueOk(field: UTField, value: string): boolean {
  const c = centsOf(value);
  if (c == null) return false;
  return field === "price" ? validatePriceCents(c, "Fiyat") == null : c >= 0;
}
