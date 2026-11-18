// Birlesik fiyat tablosunun tarafsiz veri modeli ve saf yardimcilari (React yok).
// Profil ve ilan adaptorleri kendi durumlarini bu modele cevirir; tablo yalnizca bu modeli bilir.
import type { PriceVaryOn } from "@/lib/listing-types";
import { sizeGroupOf } from "@/lib/profiles/types";

export type UTColumn = { key: string; label: string };
/** label = grup oneki cikarilmis kisa ad, title = tam ad */
export type UTRow = { key: string; label: string; title: string };
/** label null = gruba ait olmayan tek satir (baslik satiri cizilmez) */
export type UTGroup = { key: string; label: string | null; rows: UTRow[] };

/** Tek hucrenin gosterim verisi. price/cost: dolar metni; *Ph: bos iken gri yer tutucu. */
export type UTCell = {
  price: string;
  cost: string;
  pricePh: string;
  costPh: string;
  /** Etkin degerler (net kar hesabi icin), sent */
  priceCents: number | null;
  costCents: number | null;
  /** true = kombinasyon sunulmaz */
  off: boolean;
};
export const EMPTY_CELL: UTCell = { price: "", cost: "", pricePh: "", costPh: "", priceCents: null, costCents: null, off: false };

export type UTHeaderField = { price: string; cost: string; pricePh: string; costPh: string };
export const EMPTY_FIELD: UTHeaderField = { price: "", cost: "", pricePh: "", costPh: "" };

export type UTField = "price" | "cost";

export type HeaderTarget =
  | { kind: "all" }
  | { kind: "group"; key: string; rowKeys: string[] }
  | { kind: "row"; key: string }
  | { kind: "col"; key: string };

export type ToggleTarget = {
  kind: "all" | "group" | "row" | "col" | "groupCol" | "cell";
  a?: string;
  b?: string;
};

/** Kipe gore hangi girdiler duzenlenebilir. */
export type EditableFlags = { all: boolean; group: boolean; row: boolean; col: boolean; cell: boolean };

export const utCellKey = (rowKey: string, colKey: string) => `${rowKey}|${colKey}`;

/** Kip -> duzenlenebilir girdiler: none: yalniz "tumu"; size: grup + satir; color: sutun; both: hepsi. */
export function editableFlagsFor(mode: PriceVaryOn): EditableFlags {
  return {
    all: true,
    group: mode === "size" || mode === "both",
    row: mode === "size" || mode === "both",
    col: mode === "color" || mode === "both",
    cell: mode === "both",
  };
}

/** Salt okunur hucrenin ipucu metni. */
export function readOnlyHint(mode: PriceVaryOn): string {
  switch (mode) {
    case "none":
      return "Bu kipte fiyat sol üstteki “Tümü” kutusundan girilir";
    case "size":
      return "Bu kipte fiyat satır (veya grup) başlığından girilir";
    case "color":
      return "Bu kipte fiyat sütun başlığından girilir";
    default:
      return "";
  }
}

export function shortRowLabel(value: string, group: string): string {
  return value.slice(group.length).replace(/^\s*\/\s*/, "") || value;
}

/**
 * Satirlari model grubuna gore toplar (" / " oncesi). Ayni grup bitisik olmasa da ilk gorunme yerinde birlesir;
 * grupsuz satirlar tek basina (label null) kalir.
 */
export function groupRowsOf(items: readonly { key: string; value: string }[]): UTGroup[] {
  const out: UTGroup[] = [];
  const byGroup = new Map<string, UTGroup>();
  for (const it of items) {
    const v = it.value.trim();
    const g = sizeGroupOf(v);
    if (!g) {
      out.push({ key: `__single:${it.key}`, label: null, rows: [{ key: it.key, label: v, title: v }] });
      continue;
    }
    let grp = byGroup.get(g);
    if (!grp) {
      grp = { key: g, label: g, rows: [] };
      byGroup.set(g, grp);
      out.push(grp);
    }
    grp.rows.push({ key: it.key, label: shortRowLabel(v, g), title: v });
  }
  return out;
}

// --- Ac/kapat durumlari ---------------------------------------------------------------------

export type TriState = "on" | "off" | "mixed";
const tri = (on: number, total: number): TriState => (total > 0 && on === total ? "on" : on === 0 ? "off" : "mixed");

export type ToggleStates = {
  all: TriState;
  group: Record<string, TriState>;
  row: Record<string, TriState>;
  col: Record<string, TriState>;
  /** anahtar: `${grupKey}|${sutunKey}` */
  groupCol: Record<string, TriState>;
  enabled: number;
  total: number;
};

export function toggleStates(
  groups: readonly UTGroup[],
  columns: readonly UTColumn[],
  cells: Readonly<Record<string, { off: boolean } | undefined>>,
): ToggleStates {
  const colOn: Record<string, number> = {};
  const colTotal: Record<string, number> = {};
  const out: ToggleStates = { all: "off", group: {}, row: {}, col: {}, groupCol: {}, enabled: 0, total: 0 };
  for (const g of groups) {
    let gOn = 0;
    let gTotal = 0;
    const gcOn: Record<string, number> = {};
    for (const r of g.rows) {
      let rOn = 0;
      for (const c of columns) {
        const on = cells[utCellKey(r.key, c.key)]?.off === true ? 0 : 1;
        rOn += on;
        gcOn[c.key] = (gcOn[c.key] ?? 0) + on;
        colOn[c.key] = (colOn[c.key] ?? 0) + on;
        colTotal[c.key] = (colTotal[c.key] ?? 0) + 1;
      }
      out.row[r.key] = tri(rOn, columns.length);
      gOn += rOn;
      gTotal += columns.length;
    }
    out.group[g.key] = tri(gOn, gTotal);
    for (const c of columns) out.groupCol[`${g.key}|${c.key}`] = tri(gcOn[c.key] ?? 0, g.rows.length);
    out.enabled += gOn;
    out.total += gTotal;
  }
  for (const c of columns) out.col[c.key] = tri(colOn[c.key] ?? 0, colTotal[c.key] ?? 0);
  out.all = tri(out.enabled, out.total);
  return out;
}

/** Ac/kapat hedefinin kapsadigi hucre anahtarlari (`satir|sutun`). */
export function cellKeysFor(groups: readonly UTGroup[], columns: readonly UTColumn[], t: ToggleTarget): string[] {
  const keys: string[] = [];
  for (const g of groups) {
    if (t.kind === "group" || t.kind === "groupCol") {
      if (g.key !== t.a) continue;
    }
    for (const r of g.rows) {
      if (t.kind === "row" && r.key !== t.a) continue;
      if (t.kind === "cell" && r.key !== t.a) continue;
      for (const c of columns) {
        if (t.kind === "col" && c.key !== t.a) continue;
        if (t.kind === "groupCol" && c.key !== t.b) continue;
        if (t.kind === "cell" && c.key !== t.b) continue;
        keys.push(utCellKey(r.key, c.key));
      }
    }
  }
  return keys;
}

/** Tikla: hepsi aciksa kapat, degilse (kapali/karisik) ac. Donus = yeni etkin durumu. */
export const nextEnabled = (state: TriState): boolean => state !== "on";
