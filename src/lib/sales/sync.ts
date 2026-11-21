import "server-only";
import { logActivity } from "@/lib/activity/log";
import { prisma } from "@/lib/db";
import { EtsyApiError, EtsyNotConnectedError, getEtsy, type EtsyApi } from "@/lib/etsy";
import type { EtsyShopReceipt } from "@/lib/etsy/types";
import { loadSalesRefs, type SalesRefs } from "./data";
import { resolveTransaction } from "./match";
import { parseReceipt } from "./parse";
import { computeMinCreated } from "./window";

// SALT-OKUNUR: yalnizca Etsy'den GET /shops/{id}/receipts okunur (istemci getShopReceipts). Hicbir yazma yolu yok.

const PAGE_LIMIT = 100;
/** Guvenlik siniri: 100 sayfa = 10.000 siparis */
const MAX_PAGES = 100;

export type SalesSyncResult = {
  receipts: number;
  newReceipts: number;
  transactions: number;
  minCreated: number;
};

async function fetchReceipts(api: EtsyApi, minCreated: number): Promise<EtsyShopReceipt[]> {
  const out: EtsyShopReceipt[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = page * PAGE_LIMIT;
    const res = await api.getShopReceipts({ minCreated, limit: PAGE_LIMIT, offset });
    out.push(...res.results);
    if (res.results.length < PAGE_LIMIT || offset + PAGE_LIMIT >= res.count) break;
  }
  return out;
}

/** Yerel ilan/profil eslesmesini siparis kalemine uygular (sync ve yeniden esleme icin). */
function matchTx(refs: SalesRefs, tx: { etsyListingId: string; sku: string }) {
  const r = resolveTransaction(refs.index, tx);
  return { listingId: r.listing?.id ?? null, profileId: r.profileId, skuCode: r.skuCode };
}

/**
 * Etsy siparislerini yerel tablolara senkronlar (artimli). `printed` (Basildi) yerel isareti ASLA ezilmez.
 * Ag hatasi firlatilir; cagiran yakalar. Sonuc Gunluk'e yazilir.
 */
export async function syncSales(opts: { api?: EtsyApi; nowMs?: number } = {}): Promise<SalesSyncResult> {
  const nowMs = opts.nowMs ?? Date.now();
  try {
    const api = opts.api ?? (await getEtsy());
    const [last, oldestOpen] = await Promise.all([
      prisma.etsyReceipt.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
      prisma.etsyReceipt.findFirst({ where: { isShipped: false }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    ]);
    const minCreated = computeMinCreated({ lastReceiptAt: last?.createdAt ?? null, oldestOpenAt: oldestOpen?.createdAt ?? null, nowMs });
    const raw = await fetchReceipts(api, minCreated);
    const refs = await loadSalesRefs();

    let transactions = 0;
    let newReceipts = 0;
    for (const r of raw) {
      const parsed = parseReceipt(r, ({ listingId, sku }) => {
        const m = resolveTransaction(refs.index, { etsyListingId: String(listingId), sku });
        return (m.profileId && refs.nameHints.get(m.profileId)) || {};
      });
      if (!parsed) continue;
      const { receipt, transactions: txs } = parsed;
      const existing = await prisma.etsyReceipt.findUnique({ where: { receiptId: receipt.receiptId }, select: { id: true } });
      if (!existing) newReceipts++;
      await prisma.etsyReceipt.upsert({ where: { receiptId: receipt.receiptId }, create: receipt, update: { ...receipt, syncedAt: new Date() } });
      for (const t of txs) {
        const m = matchTx(refs, t);
        const data = {
          createdAt: t.createdAt,
          etsyListingId: t.etsyListingId,
          listingId: m.listingId,
          sku: t.sku,
          skuCode: m.skuCode,
          profileId: m.profileId,
          designNumber: t.designNumber,
          color: t.color,
          size: t.size,
          variations: t.named.length > 0 ? JSON.stringify(t.named.slice(0, 3)) : null,
          quantity: t.quantity,
          priceCents: t.priceCents,
          title: t.title,
          personalization: t.personalization,
        };
        // update'te printed/printedAt yok: yerel Basildi isareti korunur.
        await prisma.etsyTransaction.upsert({
          where: { transactionId: t.transactionId },
          create: { transactionId: t.transactionId, receiptId: receipt.receiptId, ...data },
          update: data,
        });
        transactions++;
      }
    }
    const result: SalesSyncResult = { receipts: raw.length, newReceipts, transactions, minCreated };
    await logActivity({
      action: "sync.sales",
      entityType: "sales",
      label: `Satışlar senkronlandı: ${newReceipts} yeni sipariş (${raw.length} okundu)`,
      details: { receipts: raw.length, newReceipts, transactions, since: new Date(minCreated * 1000).toISOString().slice(0, 10) },
    });
    return result;
  } catch (err) {
    if (!(err instanceof EtsyNotConnectedError)) {
      await logActivity({
        action: "sync.sales",
        entityType: "sales",
        label: "Satışlar senkronlanamadı",
        details: { error: err instanceof EtsyApiError ? `${err.status}: ${err.message}` : err instanceof Error ? err.name : "hata" },
        level: "error",
      });
    }
    throw err;
  }
}
