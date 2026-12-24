"use server";

import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { checkNewOrders, clearNotifications, listNotifications, loadSetup, markAllRead, markRead, unreadCount } from "@/lib/notifications/service";
import { getSyncBadge } from "@/lib/sync-ops/status";
import type { NotificationDTO, SetupItem } from "@/lib/notifications/model";

export type NotificationPanel = { setup: SetupItem[]; notifications: NotificationDTO[]; unread: number };

/** Ust cubuk paneli: kurulum durumu + bildirimler. `check` ise once yeni siparisler Etsy'den OKUNUR (5 dakikada bir). */
export async function getNotificationPanelAction(opts: { check?: boolean } = {}): Promise<NotificationPanel> {
  await requireSession();
  if (opts.check) await checkNewOrders();
  const [setup, notifications, unread] = await Promise.all([loadSetup(), listNotifications(60), unreadCount()]);
  return { setup, notifications, unread };
}

export async function markAllNotificationsReadAction(): Promise<number> {
  await requireSession();
  return markAllRead();
}

export async function markNotificationReadAction(id: string): Promise<void> {
  await requireSession();
  const p = z.string().min(1).max(64).safeParse(id);
  if (p.success) await markRead(p.data);
}

export async function clearNotificationsAction(): Promise<number> {
  await requireSession();
  return clearNotifications();
}

export async function getHeaderBadgesAction(checkOrders = false) {
  await requireSession();
  // Keep automatic order alerts on the existing five-minute cadence, off the initial load.
  if (checkOrders === true) await checkNewOrders();
  const [unread, sync] = await Promise.all([unreadCount(), getSyncBadge()]);
  return { unread, sync };
}
