import "server-only";
import { prisma } from "@/lib/db";
import { loadPrintLines } from "@/lib/print/queries";
import { aggregateNeeds, isLowStock, type NeedRow } from "./needs";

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
