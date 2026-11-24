import "server-only";
import { prisma } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings";
import { groupTuples, LEDGER_TYPE_MAP_KEY, parseOverrides, withOverride, type LedgerCategory, type LedgerOverrides, type TupleGroup } from "./classify";
import { ledgerCovers, realFeesCents, totalsByCategory, type CategoryTotals } from "./aggregate";

export async function loadOverrides(): Promise<LedgerOverrides> {
  return parseOverrides(await getSetting(LEDGER_TYPE_MAP_KEY));
}

export async function saveOverride(key: string, category: LedgerCategory | null): Promise<void> {
  await setSetting(LEDGER_TYPE_MAP_KEY, JSON.stringify(withOverride(await loadOverrides(), key, category)));
}

export type LedgerMeta = { count: number; firstAt: Date | null; lastAt: Date | null; lastSyncAt: Date | null; currency: string };

export async function loadLedgerMeta(): Promise<LedgerMeta> {
  const [count, first, last, synced] = await Promise.all([
    prisma.etsyLedgerEntry.count(),
    prisma.etsyLedgerEntry.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    prisma.etsyLedgerEntry.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true, currency: true } }),
    prisma.etsyLedgerEntry.findFirst({ orderBy: { syncedAt: "desc" }, select: { syncedAt: true } }),
  ]);
  return { count, firstAt: first?.createdAt ?? null, lastAt: last?.createdAt ?? null, lastSyncAt: synced?.syncedAt ?? null, currency: last?.currency ?? "USD" };
}

/** Veritabanindaki her ayri (tip, referans, aciklama) ucluSu; normalize aciklamayla birlestirilmis. */
export async function loadTupleGroups(): Promise<TupleGroup[]> {
  const rows = await prisma.etsyLedgerEntry.groupBy({
    by: ["ledgerType", "referenceType", "description"],
    _count: { _all: true },
    _sum: { amountCents: true },
  });
  return groupTuples(rows.map((r) => ({ ledgerType: r.ledgerType, referenceType: r.referenceType, description: r.description, count: r._count._all, sumCents: r._sum.amountCents ?? 0 })));
}

export async function loadLedgerRows(fromMs: number, toMs: number) {
  return prisma.etsyLedgerEntry.findMany({
    where: { createdAt: { gte: new Date(fromMs), lt: new Date(toMs) } },
    orderBy: { createdAt: "desc" },
    select: { entryId: true, createdAt: true, amountCents: true, currency: true, description: true, ledgerType: true, referenceType: true, referenceId: true, balanceCents: true },
  });
}

/** Satislar kar kartinda: donemi kapsiyorsa gercek Etsy ucretleri ve kirilim, aksi halde null. */
export async function loadRealFees(fromMs: number, toMs: number, nowMs: number): Promise<{ feesCents: number; totals: CategoryTotals } | null> {
  const meta = await loadLedgerMeta();
  if (!ledgerCovers({ firstMs: meta.firstAt?.getTime() ?? null, lastMs: meta.lastAt ? Math.max(meta.lastAt.getTime(), meta.lastSyncAt?.getTime() ?? 0) : null, fromMs, toMs, nowMs })) return null;
  const [rows, overrides] = await Promise.all([loadLedgerRows(fromMs, toMs), loadOverrides()]);
  const totals = totalsByCategory(rows, overrides);
  return { feesCents: realFeesCents(totals), totals };
}
