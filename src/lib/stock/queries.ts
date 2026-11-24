import "server-only";
import { prisma } from "@/lib/db";
import { loadPrintLines } from "@/lib/print/queries";
import { loadSalesRefs } from "@/lib/sales/data";
import { resolveTransaction } from "@/lib/sales/match";
import { countsAsSale } from "@/lib/sales/parse";
import { computeForecast, type ForecastResult, type SoldLine } from "./forecast";
import { aggregateNeeds, isLowStock, type NeedRow } from "./needs";
import { loadRules } from "./service";

export type StockCell = { id: string; color: string; size: string; quantity: number; threshold: number };
export type ProductView = { id: string; name: string; garmentType: string | null; supplierCode: string | null; note: string; stocks: StockCell[] };

export async function loadProducts(): Promise<ProductView[]> {
  const rows = await prisma.blankProduct.findMany({
    orderBy: { name: "asc" },
    include: { stocks: { select: { id: true, color: true, size: true, quantity: true, threshold: true } } },
  });
  return rows.map((p) => ({ id: p.id, name: p.name, garmentType: p.garmentType, supplierCode: p.supplierCode, note: p.note, stocks: p.stocks }));
}

/** Dusuk stoktaki (quantity <= threshold) stok satiri sayisi. */
export async function countLowStock(): Promise<number> {
  const rows = await prisma.blankStock.findMany({ select: { quantity: true, threshold: true } });
  return rows.filter(isLowStock).length;
}

export type MovementView = { id: string; at: Date; delta: number; reason: string; note: string; transactionId: string | null; product: string; color: string; size: string };

export async function loadMovements(take = 100, productId?: string): Promise<MovementView[]> {
  const rows = await prisma.stockMovement.findMany({
    where: productId ? { stock: { productId } } : {},
    orderBy: { createdAt: "desc" },
    take,
    include: { stock: { select: { color: true, size: true, product: { select: { name: true } } } } },
  });
  return rows.map((m) => ({ id: m.id, at: m.createdAt, delta: m.delta, reason: m.reason, note: m.note, transactionId: m.transactionId, product: m.stock.product.name, color: m.stock.color, size: m.stock.size }));
}

/** Acik, basilmamis ve eslesen kalemlerden gereken bos urunler (stok ve esikle). */
export async function loadNeeds(): Promise<{ needs: NeedRow[]; unmatched: number }> {
  const [lines, stocks] = await Promise.all([loadPrintLines(), prisma.blankStock.findMany({ select: { productId: true, color: true, size: true, quantity: true, threshold: true } })]);
  const open = lines.filter((l) => !l.printed);
  const matched = open.flatMap((l) => (l.blank.ok ? [{ productId: l.blank.productId, color: l.blank.color, size: l.blank.size, quantity: l.quantity }] : []));
  return { needs: aggregateNeeds(matched, stocks), unmatched: open.filter((l) => !l.blank.ok).length };
}

export type RuleView = { id: string; profileId: string; sizePrefix: string; productId: string };
export async function loadRuleViews(): Promise<RuleView[]> {
  return prisma.profileStockRule.findMany({ select: { id: true, profileId: true, sizePrefix: true, productId: true }, orderBy: { createdAt: "asc" } });
}

export type ForecastData = ForecastResult & { products: { id: string; name: string; supplierCode: string | null }[] };

/** Stok tahmini: son `windowDays` gunun satislari (odenmis, iptal edilmemis) profil kurallariyla bos urune eslenir; acik siparis ihtiyaci eklenir. Yalnizca okur. */
export async function loadForecast(windowDays: number, targetWeeks: number, now = new Date()): Promise<ForecastData> {
  const [refs, rules, stocks, products, first, printLines] = await Promise.all([
    loadSalesRefs(),
    loadRules(),
    prisma.blankStock.findMany({ select: { productId: true, color: true, size: true, quantity: true } }),
    prisma.blankProduct.findMany({ select: { id: true, name: true, supplierCode: true }, orderBy: { name: "asc" } }),
    prisma.etsyReceipt.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    loadPrintLines(),
  ]);
  const rows = await prisma.etsyTransaction.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - windowDays * 86_400_000) }, receipt: { isPaid: true } },
    select: { etsyListingId: true, sku: true, profileId: true, color: true, size: true, quantity: true, createdAt: true, receipt: { select: { status: true, isPaid: true } } },
  });
  const soldLines: SoldLine[] = rows
    .filter((t) => countsAsSale(t.receipt))
    .map((t) => ({ profileId: t.profileId ?? resolveTransaction(refs.index, t).profileId, color: t.color, size: t.size, quantity: t.quantity, createdAt: t.createdAt }));
  const openLines = printLines.flatMap((l) => (!l.printed && l.blank.ok ? [{ productId: l.blank.productId, color: l.blank.color, size: l.blank.size, quantity: l.quantity }] : []));
  const coverageDays = first ? Math.max(1, Math.ceil((now.getTime() - first.createdAt.getTime()) / 86_400_000)) : null;
  const result = computeForecast({ soldLines, rules, stocks, openLines, now, windowDays, targetWeeks, coverageDays });
  return { ...result, products };
}
