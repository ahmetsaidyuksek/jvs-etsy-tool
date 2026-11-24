// Etsy siparis (receipt) ayristirma. Saf fonksiyonlar; "server-only" yok (testlerde dogrudan kullanilir).
// Kaynak: Etsy Open API v3 ShopReceipt / ShopReceiptTransaction. Alanlar savunmaci okunur (eksik/null olabilir).
// ALICI KISISEL VERISI (ad, e-posta, adres, mesaj) bilerek OKUNMAZ; yalnizca ulke kodu saklanir.
import type { EtsyPrice, EtsyShopReceipt, EtsyTransaction, EtsyTransactionVariation } from "@/lib/etsy/types";

export function priceToCents(p: EtsyPrice | null | undefined): number {
  if (!p || typeof p.amount !== "number" || !Number.isFinite(p.amount)) return 0;
  const divisor = typeof p.divisor === "number" && p.divisor > 0 ? p.divisor : 100;
  return Math.round((p.amount / divisor) * 100);
}

/** `HAL-0001-CCT` -> `HAL-0001`. Bolum kodu 2-6 [A-Z0-9], ardindan en az 4 haneli numara. */
export function parseSkuCode(sku: string | null | undefined): string | null {
  if (!sku) return null;
  const m = /^([A-Za-z0-9]{2,6}-\d{4,})(?:-|$)/.exec(sku.trim());
  return m ? m[1].toUpperCase() : null;
}

export type NameHints = {
  sizeName?: string | null;
  colorName?: string | null;
  /** Profilin diger (3. vb.) varyasyon adlari: Etsy en fazla 3 varyasyon doner; bunlar kisisellestirme metnine KARISMAZ */
  otherNames?: (string | null | undefined)[];
};

export type ParsedVariations = {
  color: string | null;
  size: string | null;
  designNumber: number | null;
  personalization: string | null;
  /** Bilinen varyasyon cevaplari (beden, renk, 3. varyasyon...) sirayla */
  named: { name: string; value: string }[];
};

const eq = (a: string, b: string | null | undefined) => !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const SIZE_NAME = /^(size|beden)\b/i;
const COLOR_NAME = /^(colou?r|renk|primary colou?r|secondary colou?r)\b/i;
const DESIGN_NAME = /^design\b|^tasar[ıi]m\b/i;
const DESIGN_VALUE = /^(?:design|tasar[ıi]m)\s*#?\s*(\d+)$/i;
const PERSONALIZATION_NAME = /^personali[sz]ation$/i;
export const PERSONALIZATION_MAX = 500;

/**
 * Varyasyon cevaplarini siniflar. Profil ad ipuclari (sizeName/colorName) varsa once onlar, sonra genel adlar
 * ("Size", "Color"...). "Design N" -> tasarim numarasi. Geri kalan cevaplar kisisellestirme metnidir.
 */
export function parseVariations(variations: EtsyTransactionVariation[] | null | undefined, hints: NameHints = {}): ParsedVariations {
  const out: ParsedVariations = { color: null, size: null, designNumber: null, personalization: null, named: [] };
  const notes: string[] = [];
  for (const v of variations ?? []) {
    const name = (v.formatted_name ?? "").trim();
    const value = (v.formatted_value ?? "").trim();
    if (!value) continue;
    if (eq(name, hints.sizeName) || SIZE_NAME.test(name)) {
      out.size ??= value;
      out.named.push({ name, value });
    } else if (eq(name, hints.colorName) || COLOR_NAME.test(name)) {
      out.color ??= value;
      out.named.push({ name, value });
    } else if ((hints.otherNames ?? []).some((n) => eq(name, n))) {
      out.named.push({ name, value });
      // Profilin 3. varyasyonu gibi bilinen varyasyon: ayri bir alanda tutulmaz ama kisisellestirme metni de sayilmaz
      continue;
    } else if (DESIGN_NAME.test(name) || DESIGN_VALUE.test(value)) {
      const m = /(\d+)/.exec(value);
      if (m && out.designNumber == null) out.designNumber = Number(m[1]);
      else if (!m) notes.push(name ? `${name}: ${value}` : value);
    } else {
      notes.push(!name || PERSONALIZATION_NAME.test(name) ? value : `${name}: ${value}`);
    }
  }
  if (notes.length > 0) out.personalization = notes.join(" | ").slice(0, PERSONALIZATION_MAX);
  return out;
}

export type ParsedTransaction = {
  transactionId: string;
  receiptId: string;
  createdAt: Date;
  etsyListingId: string;
  sku: string;
  skuCode: string | null;
  quantity: number;
  priceCents: number;
  title: string;
  color: string | null;
  size: string | null;
  designNumber: number | null;
  personalization: string | null;
  named: { name: string; value: string }[];
};

export type ParsedReceipt = {
  receiptId: string;
  createdAt: Date;
  status: string;
  isPaid: boolean;
  isShipped: boolean;
  country: string | null;
  currency: string;
  grandtotalCents: number;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  discountCents: number;
  /** Kalemlerin en erken expected_ship_date'i; yoksa null */
  shipBy: Date | null;
  raw: string;
};

function tsToDate(ts: number | undefined | null): Date | null {
  return typeof ts === "number" && Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : null;
}

const CANCELED = /cancel|refund/i;
/** Iptal/iade edilmis ya da odenmemis siparis satis sayilmaz. */
export function countsAsSale(r: { status: string; isPaid: boolean }): boolean {
  return r.isPaid && !CANCELED.test(r.status);
}

export type HintsResolver = (tx: { listingId: number; sku: string }) => NameHints;

export function parseReceipt(
  raw: EtsyShopReceipt,
  hintsFor?: HintsResolver,
): { receipt: ParsedReceipt; transactions: ParsedTransaction[] } | null {
  const createdAt = tsToDate(raw.created_timestamp ?? (raw as { create_timestamp?: number }).create_timestamp);
  if (raw.receipt_id == null || !createdAt) return null;
  const receiptId = String(raw.receipt_id);
  const status = typeof raw.status === "string" ? raw.status : "";
  const currency = raw.grandtotal?.currency_code || raw.subtotal?.currency_code || "USD";
  const transactions: ParsedTransaction[] = [];
  let shipBy: Date | null = null;
  for (const t of raw.transactions ?? ([] as EtsyTransaction[])) {
    if (t.transaction_id == null || t.listing_id == null) continue;
    const ship = tsToDate(t.expected_ship_date);
    if (ship && (!shipBy || ship < shipBy)) shipBy = ship;
    const sku = (t.sku ?? "").trim();
    const parsed = parseVariations(t.variations, hintsFor?.({ listingId: t.listing_id, sku }));
    transactions.push({
      transactionId: String(t.transaction_id),
      receiptId,
      createdAt: tsToDate(t.created_timestamp) ?? createdAt,
      etsyListingId: String(t.listing_id),
      sku,
      skuCode: parseSkuCode(sku),
      quantity: Math.max(1, Math.round(Number(t.quantity) || 1)),
      priceCents: priceToCents(t.price),
      title: (t.title ?? "").slice(0, 300),
      ...parsed,
    });
  }
  const receipt: ParsedReceipt = {
    receiptId,
    createdAt,
    status,
    isPaid: raw.is_paid !== false,
    isShipped: raw.is_shipped === true,
    country: raw.country_iso ? String(raw.country_iso).slice(0, 2).toUpperCase() : null,
    currency,
    grandtotalCents: priceToCents(raw.grandtotal),
    subtotalCents: priceToCents(raw.subtotal),
    shippingCents: priceToCents(raw.total_shipping_cost),
    taxCents: priceToCents(raw.total_tax_cost),
    discountCents: priceToCents(raw.discount_amt),
    shipBy,
    raw: JSON.stringify({ updated: raw.updated_timestamp ?? null, gift: raw.is_gift === true }),
  };
  return { receipt, transactions };
}
