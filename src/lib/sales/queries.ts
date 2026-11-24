import "server-only";
import { prisma } from "@/lib/db";
import { getFeeConfig } from "@/lib/settings";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { summarize, type SaleOrder, type Totals } from "./aggregate";
import { unitCostCents } from "./cost";
import { loadSalesRefs, type SalesRefs } from "./data";
import { resolveTransaction } from "./match";
import { countsAsSale } from "./parse";
import { compareShipBy } from "./ship-by";
import { findUnsold } from "./unsold";

const DAY_MS = 86_400_000;

/** Istek zamani (sayfa bileseni render saflik kuralina takilmasin diye burada). */
export const currentTimeMs = (): number => Date.now();

type TxRow = {
  transactionId: string;
  etsyListingId: string;
  sku: string;
  designNumber: number | null;
  color: string | null;
  size: string | null;
  variations?: string | null;
  quantity: number;
  priceCents: number;
};

function parseNamed(json: string | null | undefined): { name: string; value: string }[] | undefined {
  if (!json) return undefined;
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is { name: string; value: string } => !!x && typeof x.name === "string" && typeof x.value === "string") : undefined;
  } catch {
    return undefined;
  }
}

function lineOf(refs: SalesRefs, t: TxRow) {
  const m = resolveTransaction(refs.index, t);
  const profile = m.profileId ? (refs.costProfiles.get(m.profileId) ?? null) : null;
  return {
    resolved: m,
    line: {
      transactionId: t.transactionId,
      quantity: t.quantity,
      priceCents: t.priceCents,
      sku: t.sku,
      skuCode: m.skuCode,
      designNumber: t.designNumber,
      sectionName: m.sectionName,
      profileName: m.profileName,
      color: t.color,
      size: t.size,
      variations: parseNamed(t.variations),
      unitCostCents: unitCostCents(profile, t.size, t.color),
    },
  };
}

/** [fromMs, toMs) araligindaki satis sayilan siparisler (iptal/iade/odenmemis haric). */
export async function loadOrders(fromMs: number, toMs: number, refs?: SalesRefs): Promise<SaleOrder[]> {
  const r = refs ?? (await loadSalesRefs());
  const receipts = await prisma.etsyReceipt.findMany({
    where: { createdAt: { gte: new Date(fromMs), lt: new Date(toMs) } },
    orderBy: { createdAt: "asc" },
    include: { transactions: true },
  });
  return receipts
    .filter((x) => countsAsSale(x))
    .map((x) => ({
      receiptId: x.receiptId,
      at: x.createdAt.getTime(),
      shippingCents: x.shippingCents,
      discountCents: x.discountCents,
      lines: x.transactions.map((t) => lineOf(r, t).line),
    }));
}

export type SalesMeta = { receiptCount: number; lastSyncAt: Date | null; firstReceiptAt: Date | null };

export async function loadSalesMeta(): Promise<SalesMeta> {
  const [count, last, first] = await Promise.all([
    prisma.etsyReceipt.count(),
    prisma.etsyReceipt.findFirst({ orderBy: { syncedAt: "desc" }, select: { syncedAt: true } }),
    prisma.etsyReceipt.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);
  return { receiptCount: count, lastSyncAt: last?.syncedAt ?? null, firstReceiptAt: first?.createdAt ?? null };
}

/** Panel kartı: son N gun ozeti. */
export async function loadRecentSummary(days: number, nowMs = Date.now()): Promise<{ totals: Totals; meta: SalesMeta }> {
  const fees: Required<EtsyFeeConfig> = await getFeeConfig();
  const todayStart = Math.floor(nowMs / DAY_MS) * DAY_MS;
  const orders = await loadOrders(todayStart - (days - 1) * DAY_MS, todayStart + DAY_MS);
  return { totals: summarize(orders, fees), meta: await loadSalesMeta() };
}

export type OpenItem = {
  transactionId: string;
  receiptId: string;
  createdAt: Date;
  shipBy: Date | null;
  sku: string;
  skuCode: string | null;
  designNumber: number | null;
  profileName: string | null;
  color: string | null;
  size: string | null;
  quantity: number;
  personalization: string | null;
  printed: boolean;
};

export const PRINT_FILTERS = ["unprinted", "printed", "all"] as const;
export type PrintFilter = (typeof PRINT_FILTERS)[number];
export const parsePrintFilter = (v: string | undefined): PrintFilter => ((PRINT_FILTERS as readonly string[]).includes(v ?? "") ? (v as PrintFilter) : "unprinted");

/** Acik (gonderilmemis, odenmis, iptal edilmemis) siparislerin kalemleri; kargo tarihi en yakin once (tarihsizler sonda), sonra en eskiden yeniye. */
export async function loadOpenItems(filter: PrintFilter): Promise<OpenItem[]> {
  const refs = await loadSalesRefs();
  const rows = await prisma.etsyTransaction.findMany({
    where: {
      receipt: { isShipped: false, isPaid: true },
      ...(filter === "unprinted" ? { printed: false } : filter === "printed" ? { printed: true } : {}),
    },
    orderBy: [{ createdAt: "asc" }, { transactionId: "asc" }],
    include: { receipt: { select: { status: true, isPaid: true, shipBy: true } } },
  });
  return rows
    .filter((t) => countsAsSale(t.receipt))
    .sort((a, b) => compareShipBy(a.receipt.shipBy, b.receipt.shipBy))
    .map((t) => {
      const { line } = lineOf(refs, t);
      return {
        transactionId: t.transactionId,
        receiptId: t.receiptId,
        createdAt: t.createdAt,
        shipBy: t.receipt.shipBy,
        sku: t.sku,
        skuCode: line.skuCode,
        designNumber: t.designNumber,
        profileName: line.profileName,
        color: t.color,
        size: t.size,
        quantity: t.quantity,
        personalization: t.personalization,
        printed: t.printed,
      };
    });
}

export async function loadUnsold(days: number, nowMs = Date.now()) {
  const refs = await loadSalesRefs();
  const rows = await prisma.etsyTransaction.findMany({
    where: { createdAt: { gte: new Date(nowMs - days * DAY_MS) } },
    include: { receipt: { select: { status: true, isPaid: true } } },
  });
  const soldListingIds = new Set<string>();
  const soldSkuCodes = new Set<string>();
  for (const t of rows) {
    if (!countsAsSale(t.receipt)) continue;
    const { resolved } = lineOf(refs, t);
    if (resolved.listing) soldListingIds.add(resolved.listing.id);
    if (resolved.skuCode) soldSkuCodes.add(resolved.skuCode);
  }
  return findUnsold({ listings: refs.listings, soldListingIds, soldSkuCodes, nowMs });
}
