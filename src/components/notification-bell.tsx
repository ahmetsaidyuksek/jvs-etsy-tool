"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useCallback, useRef, useState } from "react";
import { Bell, CheckCheck, CheckCircle2, Circle, ExternalLink, Trash2 } from "lucide-react";
import {
  clearNotificationsAction,
  getNotificationPanelAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  type NotificationPanel,
} from "@/app/(dashboard)/notification-actions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { INTL_TAGS } from "@/lib/i18n/config";
import { useLocale, useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { KIND_TONE, missingSetupCount, type NotificationDTO } from "@/lib/notifications/model";
import { cn } from "@/lib/utils";

const TONE_DOT = { good: "bg-emerald-500", info: "bg-sky-500", warn: "bg-amber-500", error: "bg-rose-500" } as const;

function useRelative() {
  const locale = useLocale();
  return useCallback(
    (iso: string) => {
      const diff = (new Date(iso).getTime() - Date.now()) / 1000;
      const rtf = new Intl.RelativeTimeFormat(INTL_TAGS[locale], { numeric: "auto" });
      const abs = Math.abs(diff);
      if (abs < 60) return rtf.format(Math.round(diff), "second");
      if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
      return rtf.format(Math.round(diff / 86400), "day");
    },
    [locale],
  );
}

function NotificationRow({ n, onRead }: { n: NotificationDTO; onRead: (id: string) => void }) {
  const t = useT();
  const rel = useRelative();
  const external = n.href?.startsWith("http");
  const body = (
    <div className="flex items-start gap-2.5">
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-muted-foreground/30" : TONE_DOT[KIND_TONE[n.kind]])} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm leading-snug", !n.read && "font-medium")}>{t(`notify.kinds.${n.kind}.title` as TranslationKey, n.vars)}</p>
        <p className="text-xs text-muted-foreground">{t(`notify.kinds.${n.kind}.body` as TranslationKey, n.vars)}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{rel(n.createdAt)}</p>
      </div>
      {external && <ExternalLink className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
    </div>
  );
  const cls = "block rounded-lg px-2.5 py-2 transition-colors hover:bg-muted";
  if (!n.href) {
    return (
      <li>
        <button type="button" className={cn(cls, "w-full text-left")} onClick={() => onRead(n.id)}>
          {body}
        </button>
      </li>
    );
  }
  return (
    <li>
      {external ? (
        <a href={n.href} target="_blank" rel="noreferrer" className={cls} onClick={() => onRead(n.id)}>
          {body}
        </a>
      ) : (
        <Link href={n.href} className={cls} onClick={() => onRead(n.id)}>
          {body}
        </Link>
      )}
    </li>
  );
}

// The closed bell shows unread messages plus the most recent setup count,
// once setup has been checked by opening the sheet.
export function NotificationBell({ unread, onBadgeChange }: {
  unread: number;
  onBadgeChange: (patch: { unread: number }) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"notifications" | "setup">("notifications");
  const [panel, setPanel] = useState<NotificationPanel | null>(null);
  const [pending, start] = useTransition();

  const request = useRef<Promise<void> | null>(null);
  function load(check: boolean) {
    if (request.current) return request.current;
    request.current = getNotificationPanelAction({ check })
      .then(result => {
        setPanel(result);
        onBadgeChange({ unread: result.unread });
        if (check && result.unread === 0 && missingSetupCount(result.setup) > 0) setTab("setup");
      })
      .catch(() => undefined)
      .finally(() => { request.current = null; });
    return request.current;
  }

  const missing = panel ? missingSetupCount(panel.setup) : 0;
  const badge = unread + missing;

  function onOpenChange(o: boolean) {
    setOpen(o);
    if (o) {
      void load(true);
    }
  }
  function readOne(id: string) {
    setPanel((p) => (p ? { ...p, notifications: p.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)), unread: Math.max(0, p.unread - (p.notifications.find((n) => n.id === id && !n.read) ? 1 : 0)) } : p));
    if (panel?.notifications.some(n => n.id === id && !n.read)) onBadgeChange({ unread: Math.max(0, unread - 1) });
    void markNotificationReadAction(id);
    setOpen(false);
  }
  function readAll() {
    start(async () => {
      await markAllNotificationsReadAction();
      await load(false);
    });
  }
  function clearAll() {
    start(async () => {
      await clearNotificationsAction();
      await load(false);
    });
  }

  const done = panel ? panel.setup.filter((s) => s.done).length : 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="relative" aria-label={badge > 0 ? t("notify.ariaCount", { count: badge }) : t("notify.aria")} data-testid="notification-bell" />}
      >
        <Bell className="size-5" />
        {badge > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold tabular-nums text-white" data-testid="notification-badge">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle>{t("notify.title")}</SheetTitle>
          <SheetDescription className="sr-only">{t("notify.description")}</SheetDescription>
        </SheetHeader>
        <div className="grid grid-cols-2 gap-1 border-b p-2" role="tablist">
          {(["notifications", "setup"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn("flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium", tab === k ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}
              data-testid={`notification-tab-${k}`}
            >
              {t(k === "setup" ? "notify.tabs.setup" : "notify.tabs.notifications")}
              {(k === "setup" ? missing : unread) > 0 && (
                <span className={cn("rounded-full px-1.5 text-xs tabular-nums text-white", k === "setup" ? "bg-amber-500" : "bg-rose-500")}>{k === "setup" ? missing : unread}</span>
              )}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!panel ? (
            <p className="p-4 text-sm text-muted-foreground">{t("notify.loading")}</p>
          ) : tab === "notifications" ? (
            panel.notifications.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">{t("notify.empty")}</p>
            ) : (
              <ul className="space-y-0.5" data-testid="notification-list">
                {panel.notifications.map((n) => (
                  <NotificationRow key={n.id} n={n} onRead={readOne} />
                ))}
              </ul>
            )
          ) : (
            <div className="space-y-2" data-testid="setup-list">
              <p className="px-2 pt-1 text-xs text-muted-foreground">{t("notify.setupProgress", { done, total: panel.setup.length })}</p>
              <ul className="space-y-0.5">
                {panel.setup.map((s) => (
                  <li key={s.key}>
                    <Link href={s.href} onClick={() => setOpen(false)} className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-muted" data-done={s.done}>
                      {s.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <Circle className={cn("mt-0.5 size-4 shrink-0", s.optional ? "text-muted-foreground" : "text-amber-500")} />}
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm", s.done ? "text-muted-foreground line-through decoration-muted-foreground/40" : "font-medium")}>
                          {t(`notify.setup.${s.key}.title` as TranslationKey)}
                          {s.optional && !s.done && <span className="ml-1 text-xs font-normal text-muted-foreground">{t("notify.optional")}</span>}
                        </span>
                        {!s.done && <span className="block text-xs text-muted-foreground">{t(`notify.setup.${s.key}.hint` as TranslationKey)}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {tab === "notifications" && panel && panel.notifications.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t p-2">
            <Button type="button" size="sm" variant="ghost" disabled={pending || unread === 0} onClick={readAll}>
              <CheckCheck /> {t("notify.readAll")}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" disabled={pending} onClick={clearAll}>
              <Trash2 /> {t("notify.clear")}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
