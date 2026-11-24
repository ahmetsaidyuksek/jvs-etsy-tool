import "server-only";
import { logActivity } from "@/lib/activity/log";
import { prisma } from "@/lib/db";
import { EtsyApiError, EtsyNotConnectedError, getEtsy, type EtsyApi } from "@/lib/etsy";
import { chunkWindows, ledgerSyncStart, parseLedgerEntry, type ParsedLedgerEntry } from "./parse";

// SALT-OKUNUR: yalnizca GET payment-account/ledger-entries okunur (istemci getShopLedgerEntries). Etsy'ye hicbir sey yazilmaz.

const PAGE_LIMIT = 100;
const MAX_PAGES_PER_WINDOW = 100;

export type LedgerSyncResult = { entries: number; newEntries: number; windows: number; windowsTotal: number; truncated: boolean };

/** Bir pencerenin tum sayfalarini okur; sure butcesi biterse null (yarim pencere yazilmaz, sonraki senkron yeniden dener). */
async function fetchWindow(api: EtsyApi, w: { minCreated: number; maxCreated: number }, deadlineMs: number): Promise<ParsedLedgerEntry[] | null> {
  const out: ParsedLedgerEntry[] = [];
  for (let page = 0; page < MAX_PAGES_PER_WINDOW; page++) {
    if (Date.now() > deadlineMs) return null;
    const offset = page * PAGE_LIMIT;
    const res = await api.getShopLedgerEntries({ minCreated: w.minCreated, maxCreated: w.maxCreated, limit: PAGE_LIMIT, offset });
    for (const raw of res.results) {
      const p = parseLedgerEntry(raw);
      if (p) out.push(p);
    }
    if (res.results.length < PAGE_LIMIT || offset + PAGE_LIMIT >= res.count) break;
  }
  return out;
}

/**
 * Hesap hareketlerini artimli senkronlar: en son kayittan (yoksa son 365 gun) bugune 30 gunluk pencerelerle, eskiden yeniye.
 * Tamamlanan pencereler yazilir; sure butcesi dolarsa `truncated` doner ve sonraki cagri kalinan yerden surer.
 */
export async function syncLedger(opts: { api?: EtsyApi; nowMs?: number; budgetMs?: number } = {}): Promise<LedgerSyncResult> {
  const nowMs = opts.nowMs ?? Date.now();
  const deadline = Date.now() + (opts.budgetMs ?? 45_000);
  try {
    const api = opts.api ?? (await getEtsy());
    const last = await prisma.etsyLedgerEntry.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    const windows = chunkWindows(ledgerSyncStart(last?.createdAt ?? null, nowMs), Math.floor(nowMs / 1000));
    let entries = 0;
    let newEntries = 0;
    let done = 0;
    let truncated = false;
    for (const w of windows) {
      const parsed = await fetchWindow(api, w, deadline);
      if (parsed === null) {
        truncated = true;
        break;
      }
      const existing = new Set(
        (await prisma.etsyLedgerEntry.findMany({ where: { entryId: { in: parsed.map((p) => p.entryId) } }, select: { entryId: true } })).map((r) => r.entryId),
      );
      for (const p of parsed) {
        if (!existing.has(p.entryId)) newEntries++;
        await prisma.etsyLedgerEntry.upsert({ where: { entryId: p.entryId }, create: p, update: { ...p, syncedAt: new Date() } });
      }
      entries += parsed.length;
      done++;
    }
    const result: LedgerSyncResult = { entries, newEntries, windows: done, windowsTotal: windows.length, truncated };
    await logActivity({
      action: "sync.ledger",
      entityType: "ledger",
      label: `Hesap hareketleri senkronlandı: ${newEntries} yeni kayıt (${entries} okundu)`,
      details: { entries, newEntries, windows: done, windowsTotal: windows.length, truncated },
    });
    return result;
  } catch (err) {
    if (!(err instanceof EtsyNotConnectedError)) {
      await logActivity({
        action: "sync.ledger",
        entityType: "ledger",
        label: "Hesap hareketleri senkronlanamadı",
        details: { error: err instanceof EtsyApiError ? `${err.status}: ${err.message}` : err instanceof Error ? err.name : "hata" },
        level: "error",
      });
    }
    throw err;
  }
}
