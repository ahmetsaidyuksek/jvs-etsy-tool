import "server-only";
import { prisma } from "@/lib/db";
import { loadSalesRefs } from "@/lib/sales/data";
import { resolveTransaction } from "@/lib/sales/match";
import { resolveBlank, stockKey, type StockRule } from "./resolve";

export const MOVEMENT_REASONS = ["print", "manual", "purchase", "correction"] as const;
export type MovementReason = (typeof MOVEMENT_REASONS)[number];

type Db = typeof prisma;

export async function loadRules(db: Db = prisma): Promise<StockRule[]> {
  const rows = await db.profileStockRule.findMany({ select: { profileId: true, sizePrefix: true, productId: true } });
  return rows;
}

export type PrintStockResult = { deducted: number; reverted: number; unmatched: number; changed: number };

/**
 * "Basildi" isaretine bagli stok dususu. IDEMPOTENT: her kalem icin print hareketlerinin NET toplami (stok satiri basina) bakilir ve
 * hedefe (isaretliyse -adet, degilse 0) tamamlanir; ayni islem tekrar edilirse hareket uretilmez. Stok negatife inebilir.
 * Isaretleme eslesen stok satirini (yoksa 0 miktarla olusturarak) dusurur; kaldirma, hareketlerin kayitli oldugu stok satirina geri ekler.
 */
export async function applyPrintedStock(transactionIds: readonly string[], printed: boolean, db: Db = prisma): Promise<PrintStockResult> {
  const result: PrintStockResult = { deducted: 0, reverted: 0, unmatched: 0, changed: 0 };
  if (transactionIds.length === 0) return result;
  const [txs, rules, moves] = await Promise.all([
    db.etsyTransaction.findMany({
      where: { transactionId: { in: [...transactionIds] } },
      select: { transactionId: true, quantity: true, color: true, size: true, etsyListingId: true, sku: true, profileId: true },
    }),
    loadRules(db),
    db.stockMovement.findMany({ where: { reason: "print", transactionId: { in: [...transactionIds] } }, select: { stockId: true, delta: true, transactionId: true } }),
  ]);
  // Kalemin profili: kayitta yoksa Baski merkezindeki ile ayni yolla ilandan (etsyListingId / SKU) cozulur
  const refs = txs.some((t) => !t.profileId) ? await loadSalesRefs() : null;
  const profileOf = (t: (typeof txs)[number]) => t.profileId ?? (refs ? resolveTransaction(refs.index, t).profileId : null);
  const existingStocks = await db.blankStock.findMany({ select: { id: true, productId: true, color: true, size: true } });
  const stockIdByKey = new Map(existingStocks.map((s) => [stockKey(s.productId, s.color, s.size), s.id]));

  for (const tx of txs) {
    const net = new Map<string, number>();
    for (const m of moves) if (m.transactionId === tx.transactionId) net.set(m.stockId, (net.get(m.stockId) ?? 0) + m.delta);

    let targetStockId: string | null = null;
    if (printed) {
      const r = resolveBlank(rules, { profileId: profileOf(tx), color: tx.color, size: tx.size });
      if (!r.ok) {
        result.unmatched++;
      } else {
        const key = stockKey(r.productId, r.color, r.size);
        targetStockId = stockIdByKey.get(key) ?? null;
        if (!targetStockId) {
          const created = await db.blankStock.create({ data: { productId: r.productId, color: r.color, size: r.size, quantity: 0, threshold: 0 } });
          targetStockId = created.id;
          stockIdByKey.set(key, created.id);
        }
      }
    }

    const writes: { stockId: string; delta: number }[] = [];
    for (const [stockId, n] of net) {
      // hedef stok disindaki net dusumler geri alinir (eslesme degistiyse ya da isaret kaldirildiysa)
      if (stockId !== targetStockId && n !== 0) writes.push({ stockId, delta: -n });
    }
    if (targetStockId) {
      const want = -Math.max(1, tx.quantity);
      const delta = want - (net.get(targetStockId) ?? 0);
      if (delta !== 0) writes.push({ stockId: targetStockId, delta });
    }
    if (writes.length === 0) continue;
    await db.$transaction(
      writes.flatMap((w) => [
        db.stockMovement.create({ data: { stockId: w.stockId, delta: w.delta, reason: "print", transactionId: tx.transactionId, note: printed ? "" : "revert" } }),
        db.blankStock.update({ where: { id: w.stockId }, data: { quantity: { increment: w.delta } } }),
      ]),
    );
    result.changed++;
    for (const w of writes) {
      if (w.delta < 0) result.deducted += -w.delta;
      else result.reverted += w.delta;
    }
  }
  return result;
}

async function findOrCreateStock(db: Db, productId: string, color: string, size: string) {
  const key = stockKey(productId, color, size);
  const rows = await db.blankStock.findMany({ where: { productId } });
  const hit = rows.find((s) => stockKey(s.productId, s.color, s.size) === key);
  if (hit) return hit;
  return db.blankStock.create({ data: { productId, color: color.trim(), size: size.trim(), quantity: 0, threshold: 0 } });
}

/** Elle sayim/duzeltme: miktari ve/veya esigi ayarlar; miktar degisirse hareket (reason) yazar. */
export async function setStockCell(
  input: { productId: string; color: string; size: string; quantity?: number; threshold?: number; reason?: "manual" | "correction"; note?: string },
  db: Db = prisma,
) {
  const stock = await findOrCreateStock(db, input.productId, input.color, input.size);
  const ops = [];
  if (input.quantity !== undefined && input.quantity !== stock.quantity) {
    ops.push(db.stockMovement.create({ data: { stockId: stock.id, delta: input.quantity - stock.quantity, reason: input.reason ?? "correction", note: input.note ?? "" } }));
  }
  const data: { quantity?: number; threshold?: number } = {};
  if (input.quantity !== undefined) data.quantity = input.quantity;
  if (input.threshold !== undefined) data.threshold = input.threshold;
  if (Object.keys(data).length === 0) return stock;
  ops.push(db.blankStock.update({ where: { id: stock.id }, data }));
  const res = await db.$transaction(ops);
  return res[res.length - 1] as typeof stock;
}

/** Hizli +/- ya da tedarikci teslimi: delta kadar degistirir ve hareket yazar. */
export async function adjustStock(
  input: { productId: string; color: string; size: string; delta: number; reason: "manual" | "purchase"; note?: string },
  db: Db = prisma,
) {
  if (!Number.isInteger(input.delta) || input.delta === 0) return null;
  const stock = await findOrCreateStock(db, input.productId, input.color, input.size);
  const [, updated] = await db.$transaction([
    db.stockMovement.create({ data: { stockId: stock.id, delta: input.delta, reason: input.reason, note: input.note ?? "" } }),
    db.blankStock.update({ where: { id: stock.id }, data: { quantity: { increment: input.delta } } }),
  ]);
  return updated;
}
