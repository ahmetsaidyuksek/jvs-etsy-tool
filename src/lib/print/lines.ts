// Baski merkezi: satir modeli, filtre, siparise gruplama ve ZIP dosya adlari. Saf modul ("server-only" yok).
import { DESIGN_ROLES, DESIGN_ROLE_SUFFIX, type DesignRole } from "@/lib/design-roles";
import { compareShipBy } from "@/lib/sales/ship-by";
import type { UnmatchedReason } from "@/lib/stock/resolve";

export type PrintFile = { id: string; role: string; mimeType: string };

export type PrintBlank =
  | { ok: true; productId: string; productName: string; color: string; size: string; stockQty: number | null; threshold: number }
  | { ok: false; reason: UnmatchedReason };

export type PrintLine = {
  transactionId: string;
  receiptId: string;
  /** Siparis icindeki kalem sirasi (1 tabanli; tum kalemler uzerinden, filtreden bagimsiz) */
  lineNo: number;
  createdAt: Date;
  /** Siparisin beklenen kargo tarihi (bilinmiyorsa null) */
  shipBy: Date | null;
  sku: string;
  skuCode: string | null;
  designNumber: number | null;
  sectionName: string | null;
  profileName: string | null;
  color: string | null;
  size: string | null;
  quantity: number;
  personalization: string | null;
  printed: boolean;
  blank: PrintBlank;
  /** Yuklenmis tasarim dosyalari (on yuz basta) */
  files: PrintFile[];
};

export type PrintFilters = { from: string; to: string; section: string; product: string; show: "unprinted" | "all" };
export const EMPTY_PRINT_FILTERS: PrintFilters = { from: "", to: "", section: "", product: "", show: "unprinted" };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export function parsePrintFilters(get: (k: string) => string | undefined): PrintFilters {
  const day = (v: string | undefined) => (v && DAY_RE.test(v) ? v : "");
  return {
    from: day(get("from")),
    to: day(get("to")),
    section: (get("section") ?? "").slice(0, 80),
    product: (get("product") ?? "").slice(0, 40),
    show: get("show") === "all" ? "all" : "unprinted",
  };
}

/** Filtre sorgusu (liste sayfasina ve forma tasinir). */
export function filtersQuery(f: PrintFilters): string {
  const qs = new URLSearchParams();
  if (f.from) qs.set("from", f.from);
  if (f.to) qs.set("to", f.to);
  if (f.section) qs.set("section", f.section);
  if (f.product) qs.set("product", f.product);
  if (f.show === "all") qs.set("show", "all");
  return qs.toString();
}

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

export function filterLines(lines: readonly PrintLine[], f: PrintFilters): PrintLine[] {
  return lines.filter((l) => {
    if (f.show === "unprinted" && l.printed) return false;
    const d = dayOf(l.createdAt);
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
    if (f.section && (l.sectionName ?? "") !== f.section) return false;
    if (f.product && !(l.blank.ok && l.blank.productId === f.product)) return false;
    return true;
  });
}

export type ReceiptGroup = { receiptId: string; createdAt: Date; shipBy: Date | null; lines: PrintLine[] };

/** Siparise gore gruplar: kargo tarihi en yakin once (tarihsizler sonda), esitlikte en eskiden yeniye; kalemler sirayla. */
export function groupByReceipt(lines: readonly PrintLine[]): ReceiptGroup[] {
  const map = new Map<string, ReceiptGroup>();
  for (const l of lines) {
    const g = map.get(l.receiptId) ?? { receiptId: l.receiptId, createdAt: l.createdAt, shipBy: l.shipBy, lines: [] };
    g.lines.push(l);
    map.set(l.receiptId, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, lines: g.lines.sort((a, b) => a.lineNo - b.lineNo) }))
    .sort((a, b) => compareShipBy(a.shipBy, b.shipBy) || a.createdAt.getTime() - b.createdAt.getTime() || a.receiptId.localeCompare(b.receiptId));
}

const roleRank = (r: string) => {
  const i = (DESIGN_ROLES as readonly string[]).indexOf(r);
  return i < 0 ? 99 : i;
};
export const sortFiles = <T extends { role: string }>(files: readonly T[]): T[] => [...files].sort((a, b) => roleRank(a.role) - roleRank(b.role));

const BAD = /[\/:*?"<>|\u0000-\u001f]/g;
const clean = (s: string) => s.replace(BAD, "-").replace(/\s+/g, " ").trim();

/** MIME turunden uzanti (varsayilan png). */
export function extForMime(mime: string): string {
  if (/jpe?g/i.test(mime)) return "jpg";
  if (/webp/i.test(mime)) return "webp";
  if (/gif/i.test(mime)) return "gif";
  return "png";
}

/**
 * ZIP girdi adi: "<siparis>-<kalem> <SKU>-<tasarim> <rol> <renk> <beden>.png". Rol eki ASCII (on yuz icin "front").
 * Ayni ad cakisirsa cagiran ` (2)` ekler (uniqueNames).
 */
export function zipEntryName(line: Pick<PrintLine, "receiptId" | "lineNo" | "skuCode" | "sku" | "designNumber" | "color" | "size">, file: PrintFile): string {
  const role = isRole(file.role) ? (DESIGN_ROLE_SUFFIX[file.role] || "front") : file.role;
  const sku = line.skuCode ?? (line.sku || "SKU");
  const parts = [`${line.receiptId}-${line.lineNo}`, `${sku}-${line.designNumber ?? 0}`, role, line.color ?? "", line.size ?? ""].map(clean).filter(Boolean);
  return `${parts.join(" ")}.${extForMime(file.mimeType)}`;
}

const isRole = (r: string): r is DesignRole => (DESIGN_ROLES as readonly string[]).includes(r);

/** Cakisan adlara " (2)", " (3)" ekler. */
export function uniqueNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = n.toLowerCase();
    const c = (seen.get(k) ?? 0) + 1;
    seen.set(k, c);
    if (c === 1) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? `${n.slice(0, dot)} (${c})${n.slice(dot)}` : `${n} (${c})`;
  });
}
