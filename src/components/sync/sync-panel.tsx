"use client";

import Link from "@/components/ui/navigation-link";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useT } from "@/lib/i18n/client";
import type { SyncStatusData } from "@/lib/sync-ops/status";
import { cn } from "@/lib/utils";
import { getSyncStatusAction } from "./actions";
import { SyncStatusList } from "./sync-status-list";

const POLL_MS = 5 * 60_000;

/** Hata > sorun > yok (istemci; sunucudaki overallStatus ile ayni kural). */
function worst(data: SyncStatusData | null): "error" | "issues" | "ok" {
  if (!data) return "ok";
  if (data.items.some((i) => i.status === "error")) return "error";
  if (data.items.some((i) => i.status === "issues")) return "issues";
  return "ok";
}

/** Ust cubuk: bildirim zilinin yanindaki Senkron dugmesi; tum senkronlarin durumu ve calistirma. */
export function SyncPanel() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SyncStatusData | null>(null);

  const load = useCallback(() => {
    getSyncStatusAction().then(setData, () => undefined);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 2000);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const w = worst(data);

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) load();
      }}
    >
      <SheetTrigger render={<Button variant="ghost" size="icon" className="relative" aria-label={t("syncPanel.aria")} data-testid="sync-panel" />}>
        <RefreshCw className="size-5" />
        {w !== "ok" && <span className={cn("absolute right-1 top-1 size-2.5 rounded-full ring-2 ring-background", w === "error" ? "bg-rose-500" : "bg-amber-500")} data-testid="sync-panel-dot" />}
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle>{t("syncPanel.title")}</SheetTitle>
          <SheetDescription>{t("syncPanel.description")}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {data ? <SyncStatusList data={data} compact onReload={load} /> : <p className="p-4 text-sm text-muted-foreground">{t("notify.loading")}</p>}
        </div>
        <div className="border-t p-3 text-right">
          <Link href="/settings?tab=senkron" onClick={() => setOpen(false)} className="text-sm text-primary hover:underline">
            {t("syncPanel.openSettings")} →
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
