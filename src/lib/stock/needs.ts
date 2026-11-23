// Gereken bos urun hesabi ve tedarikci siparisi satirlari. Saf modul.
import { stockKey, type BlankRef } from "./resolve";

export type NeedLine = BlankRef & { quantity: number };
export type StockRow = { productId: string; color: string; size: string; quantity: number; threshold: number };
export type ProductInfo = { id: string; name: string; supplierCode: string | null };

export type NeedRow = {
  productId: string;
  color: string;
  size: string;
  needed: number;
  inStock: number;
  threshold: number;
  /** needed - inStock (negatifse 0) */
  missing: number;
  /** Tedarikciden istenecek: needed - inStock + threshold tamponu, en az 0 */
  toOrder: number;
};

/** Eslesmis acik kalemleri urun/renk/beden bazinda toplar; mevcut stok ve esik ile birlestirir. Stok kaydi olmayan kombinasyon 0 sayilir. */
export function aggregateNeeds(lines: readonly NeedLine[], stocks: readonly StockRow[]): NeedRow[] {
  const stockByKey = new Map(stocks.map((s) => [stockKey(s.productId, s.color, s.size), s]));
  const acc = new Map<string, { productId: string; color: string; size: string; needed: number }>();
  for (const l of lines) {
    const k = stockKey(l.productId, l.color, l.size);
    const cur = acc.get(k);
    if (cur) cur.needed += l.quantity;
    else acc.set(k, { productId: l.productId, color: l.color, size: l.size, needed: l.quantity });
  }
  const rows: NeedRow[] = [];
  for (const [k, a] of acc) {
    const s = stockByKey.get(k);
    const inStock = s?.quantity ?? 0;
    const threshold = s?.threshold ?? 0;
    rows.push({
      productId: a.productId,
      color: s?.color ?? a.color,
      size: s?.size ?? a.size,
      needed: a.needed,
      inStock,
      threshold,
      missing: Math.max(0, a.needed - inStock),
      toOrder: Math.max(0, a.needed - inStock + threshold),
    });
  }
  return rows.sort((x, y) => x.productId.localeCompare(y.productId) || x.color.localeCompare(y.color) || x.size.localeCompare(y.size, undefined, { numeric: true }));
}

export type SupplierRow = {
  product: string;
  supplierCode: string;
  color: string;
  size: string;
  needed: number;
  inStock: number;
  toOrder: number;
};

/** Tedarikci siparisi: yalnizca siparis edilecek (> 0) satirlar; urun adi, sonra renk, beden sirasiyla. */
export function supplierRows(needs: readonly NeedRow[], products: readonly ProductInfo[]): SupplierRow[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  return needs
    .filter((n) => n.toOrder > 0)
    .map((n) => {
      const p = byId.get(n.productId);
      return { product: p?.name ?? n.productId, supplierCode: p?.supplierCode ?? "", color: n.color, size: n.size, needed: n.needed, inStock: n.inStock, toOrder: n.toOrder };
    })
    .sort((a, b) => a.product.localeCompare(b.product) || a.color.localeCompare(b.color) || a.size.localeCompare(b.size, undefined, { numeric: true }));
}

/** Dusuk stok: quantity <= threshold. */
export function isLowStock(s: { quantity: number; threshold: number }): boolean {
  return s.quantity <= s.threshold;
}
