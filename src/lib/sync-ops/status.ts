// Senkron durumu (sunucu): ust cubuktaki Senkron paneli ve Ayarlar > Senkron icin tek liste.
// Ilanlar ve Satislar Etsy'den yalnizca okur; digerleri kontrol -> onizleme -> onay akisindadir.
import "server-only";
import { prisma } from "@/lib/db";
import { lastSalesSync } from "@/lib/sales/service";
import { ALL_SYNC_ORDER } from "./all";
import { isDriveConnected, isEtsyConnected } from "./connections";
import { ETSY_KINDS } from "./health-check";
import { getLatestRuns } from "./run-store";
import { SYNC_KINDS, type SyncKind } from "./types";

export type SyncItemId = "listings" | "sales" | SyncKind;
export type SyncItemStatus = "ok" | "issues" | "error" | "skipped" | "never";

export type SyncStatusItem = {
  id: SyncItemId;
  /** Hangi baglanti gerekli */
  needs: "etsy" | "drive";
  ready: boolean;
  lastAt: string | null;
  status: SyncItemStatus;
  trigger: "manual" | "cron" | null;
  /** Kisa ayrinti (sayilar); gizli bilgi yok */
  pending: number;
  warnings: number;
  error: string | null;
};

export type SyncStatusData = { items: SyncStatusItem[]; nightlyAt: string | null; cronOk: boolean; etsy: boolean; drive: boolean };

/** Panel rozeti: en kotu durum (hata > sorun > yok). */
export function overallStatus(items: readonly Pick<SyncStatusItem, "status">[]): "error" | "issues" | "ok" {
  if (items.some((i) => i.status === "error")) return "error";
  if (items.some((i) => i.status === "issues")) return "issues";
  return "ok";
}

// Badge reads never resolve credentials, parse run summaries or fetch sales.
export async function getSyncBadge(): Promise<ReturnType<typeof overallStatus>> {
  const [latest, log] = await Promise.all([
    prisma.syncRun.groupBy({
      by: ["kind"],
      where: { kind: { in: [...SYNC_KINDS] } },
      _max: { startedAt: true },
    }),
    prisma.activityLog.findFirst({
      where: { action: "sync.listings" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, level: true },
    }),
  ]);
  const runs = latest.length ? await prisma.syncRun.findMany({
    where: { OR: latest.map(row => ({ kind: row.kind, startedAt: row._max.startedAt! })) },
    select: { status: true },
  }) : [];
  if (runs.some(row => row.status === "error")) return "error";
  if (runs.some(row => row.status === "issues")) return "issues";
  if (log?.level === "warn") {
    const newer = await prisma.listing.findFirst({ where: { lastSyncedAt: { gt: log.createdAt } }, select: { id: true } });
    if (!newer) return "issues";
  }
  return "ok";
}

async function lastListingsSync(): Promise<{ at: Date | null; warn: boolean }> {
  const [log, max] = await Promise.all([
    prisma.activityLog.findFirst({ where: { action: "sync.listings" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, level: true } }),
    prisma.listing.aggregate({ _max: { lastSyncedAt: true } }),
  ]);
  const a = log?.createdAt ?? null;
  const b = max._max.lastSyncedAt ?? null;
  const at = a && b ? (a > b ? a : b) : (a ?? b);
  return { at, warn: log?.level === "warn" && at === a };
}

export async function getSyncStatus(): Promise<SyncStatusData> {
  const [etsy, drive, runs, listings, sales] = await Promise.all([isEtsyConnected(), isDriveConnected(), getLatestRuns(), lastListingsSync(), lastSalesSync()]);
  const items: SyncStatusItem[] = [
    { id: "listings", needs: "etsy", ready: etsy, lastAt: listings.at?.toISOString() ?? null, status: listings.at ? (listings.warn ? "issues" : "ok") : "never", trigger: null, pending: 0, warnings: 0, error: null },
    { id: "sales", needs: "etsy", ready: etsy, lastAt: sales?.toISOString() ?? null, status: sales ? "ok" : "never", trigger: null, pending: 0, warnings: 0, error: null },
  ];
  for (const kind of ALL_SYNC_ORDER) {
    const r = runs.get(kind);
    const needs = ETSY_KINDS.includes(kind) ? "etsy" : "drive";
    const st = r?.status;
    items.push({
      id: kind,
      needs,
      ready: needs === "etsy" ? etsy : drive,
      lastAt: r?.startedAt.toISOString() ?? null,
      status: st === "ok" || st === "issues" || st === "error" || st === "skipped" ? st : "never",
      trigger: r ? (r.trigger === "cron" ? "cron" : "manual") : null,
      pending: r?.summary.pending ?? 0,
      warnings: r?.summary.warnings ?? 0,
      error: r?.summary.error ?? null,
    });
  }
  const nightly = [...runs.values()].filter((r) => r.trigger === "cron").sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
  return { items, nightlyAt: nightly?.startedAt.toISOString() ?? null, cronOk: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 16), etsy, drive };
}
