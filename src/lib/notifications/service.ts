// Bildirimler: yazma/okuma (yerel veritabani) ve kurulum durumu. Etsy'ye YALNIZCA okuma (yeni siparis kontrolu) yapilir.
import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma } from "@/lib/db";
import { getConnectionStatus, getEtsy } from "@/lib/etsy";
import { getConnectionInfo } from "@/lib/drive/connection";
import { isPickerConfiguredOnServer } from "@/lib/drive/picker-config";
import { getListingDefaults } from "@/lib/settings";
import { buildSetup, formatMoney, isNotificationKind, parseVars, type NotificationDTO, type NotificationKind, type SetupItem } from "./model";

const KEEP_DAYS = 60;
const KEEP_MAX = 300;

async function notificationKey(key: string) {
  const { workspaceId, accountId, shopRecordId } = await getBusinessScope();
  return JSON.stringify([workspaceId, accountId, shopRecordId, key]);
}

/** Bildirim yazar. Ayni `dedupeKey` daha once yazildiysa hicbir sey yapmaz. Hata yutulur (bildirim asil isi bozmaz). */
export async function notify(n: { kind: NotificationKind; vars?: Record<string, string | number>; href?: string | null; dedupeKey?: string | null }): Promise<void> {
  try {
    const data = { kind: n.kind, vars: JSON.stringify(n.vars ?? {}), href: n.href ?? null, dedupeKey: n.dedupeKey ? await notificationKey(n.dedupeKey) : null };
    if (data.dedupeKey) await prisma.notification.upsert({ where: { dedupeKey: data.dedupeKey }, create: data, update: {} });
    else await prisma.notification.create({ data });
  } catch {
    // yut
  }
}

export async function listNotifications(limit = 50): Promise<NotificationDTO[]> {
  const rows = await prisma.notification.findMany({ orderBy: { createdAt: "desc" }, take: Math.min(Math.max(limit, 1), 200) });
  return rows.flatMap((r) =>
    isNotificationKind(r.kind) ? [{ id: r.id, kind: r.kind, vars: parseVars(r.vars), href: r.href, read: r.readAt !== null, createdAt: r.createdAt.toISOString() }] : [],
  );
}

export const unreadCount = (): Promise<number> => prisma.notification.count({ where: { readAt: null } });

export async function markAllRead(): Promise<number> {
  return (await prisma.notification.updateMany({ where: { readAt: null }, data: { readAt: new Date() } })).count;
}

export async function markRead(id: string): Promise<void> {
  await prisma.notification.updateMany({ where: { id, readAt: null }, data: { readAt: new Date() } });
}

export async function clearNotifications(): Promise<number> {
  return (await prisma.notification.deleteMany({})).count;
}

/** 60 gunden eski ve en yeni 300'un disindakileri siler. */
export async function purgeOldNotifications(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  const { shopRecordId } = await getBusinessScope();
  let n = (await prisma.notification.deleteMany({ where: { AND: [{ shopRecordId: shopRecordId ?? "" }], createdAt: { lt: cutoff } } })).count;
  const extra = await prisma.notification.findMany({ where: { AND: [{ shopRecordId: shopRecordId ?? "" }] }, orderBy: { createdAt: "desc" }, skip: KEEP_MAX, select: { id: true } });
  if (extra.length) n += (await prisma.notification.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } })).count;
  return n;
}

// --- Yeni siparis kontrolu (salt okuma) ----------------------------------------------------------------

const SINCE_KEY = "notify_receipts_since";
const CHECKED_KEY = "notify_receipts_checked_at";
const MIN_INTERVAL_MS = 5 * 60_000;

async function getSettingNum(key: string): Promise<number | null> {
  const r = await prisma.setting.findUnique({ where: { key } });
  const n = Number(r?.value);
  return r && Number.isFinite(n) ? n : null;
}
async function setSetting(key: string, value: string): Promise<void> {
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export type OrderCheck = { checked: boolean; created: number; reason?: "throttled" | "not-connected" | "first-run" | "error" };

/**
 * Etsy'den son kontrolden sonraki siparisleri OKUR ve her biri icin "Yeni siparis" bildirimi yazar (alici bilgisi saklanmaz).
 * Ilk calismada gecmis siparisler bildirilmez, yalnizca baslangic zamani kaydedilir. En fazla 5 dakikada bir (force haric).
 */
export async function checkNewOrders(opts: { force?: boolean; now?: Date } = {}): Promise<OrderCheck> {
  const now = opts.now ?? new Date();
  try {
    const last = await getSettingNum(CHECKED_KEY);
    if (!opts.force && last !== null && now.getTime() - last < MIN_INTERVAL_MS) return { checked: false, created: 0, reason: "throttled" };
    const status = await getConnectionStatus();
    if (!status.connected) return { checked: false, created: 0, reason: "not-connected" };
    await setSetting(CHECKED_KEY, String(now.getTime()));
    const since = await getSettingNum(SINCE_KEY);
    const nowSec = Math.floor(now.getTime() / 1000);
    if (since === null) {
      await setSetting(SINCE_KEY, String(nowSec));
      return { checked: true, created: 0, reason: "first-run" };
    }
    const receipts = await (await getEtsy()).getRecentReceipts(since + 1, 100);
    let maxTs = since;
    let created = 0;
    for (const r of receipts) {
      const ts = r.created_timestamp ?? r.create_timestamp ?? nowSec;
      maxTs = Math.max(maxTs, ts);
      const items = (r.transactions ?? []).reduce((a, x) => a + (x.quantity ?? 1), 0);
      const first = (r.transactions ?? [])[0]?.title ?? "";
      const before = await prisma.notification.count({ where: { dedupeKey: await notificationKey(`sale:${r.receipt_id}`) } });
      await notify({
        kind: "sale",
        vars: { total: formatMoney(r.grandtotal), items: items || 1, title: first.slice(0, 80) },
        href: `https://www.etsy.com/your/orders/sold?order_id=${r.receipt_id}`,
        dedupeKey: `sale:${r.receipt_id}`,
      });
      if (before === 0) created++;
    }
    await setSetting(SINCE_KEY, String(maxTs));
    return { checked: true, created };
  } catch {
    return { checked: false, created: 0, reason: "error" };
  }
}

// --- Kurulum ---------------------------------------------------------------------------------------------

export async function loadSetup(): Promise<SetupItem[]> {
  const [etsy, drive, defaults, sections, activeProfiles, mockupTemplates, colorModels] = await Promise.all([
    getConnectionStatus().catch(() => ({ connected: false })),
    getConnectionInfo().catch(() => null),
    getListingDefaults(),
    prisma.section.count(),
    prisma.listingProfile.count({ where: { isActive: true } }),
    prisma.libraryMockup.count({ where: { status: "uploaded" } }),
    prisma.catalogModelColor.groupBy({ by: ["modelId"] }).then((r) => r.length),
  ]);
  const secret = process.env.CRON_SECRET;
  return buildSetup({
    etsyConnected: etsy.connected,
    driveConnected: drive !== null,
    driveRoot: Boolean(drive?.rootFolderId),
    pickerConfigured: isPickerConfiguredOnServer(),
    cronSecret: Boolean(secret && secret.length >= 16),
    defaults: { shipping: !!defaults.shippingProfileId, returnPolicy: !!defaults.returnPolicyId, readiness: !!defaults.readinessStateId, taxonomy: !!defaults.taxonomyId },
    sections,
    activeProfiles,
    mockupTemplates,
    catalogColorModels: colorModels,
  });
}
