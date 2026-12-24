"use client";

import Link from "@/components/ui/navigation-link";
import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useT } from "@/lib/i18n/client";
import type { SyncStatusData } from "@/lib/sync-ops/status";
import { cn } from "@/lib/utils";
import { getSyncStatusAction } from "./actions";
import { SyncStatusList } from "./sync-status-list";


/** Hata > sorun > yok (istemci; sunucudaki overallStatus ile ayni kural). */
function worst(data: SyncStatusData | null): "error" | "issues" | "ok" {
  if (!data) return "ok";
  if (data.items.some((i) => i.status === "error")) return "error";
  if (data.items.some((i) => i.status === "issues")) return "issues";
  return "ok";
}

/** Ust cubuk: bildirim zilinin yanindaki Senkron dugmesi; tum senkronlarin durumu ve calistirma. */
export function SyncPanel({ status, onBadgeChange }: {
  status: ReturnType<typeof worst>;
  onBadgeChange: (patch: { sync: ReturnType<typeof worst> }) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SyncStatusData | null>(null);

  const request = useRef<Promise<void> | null>(null);
  function load() {
    if (request.current) return request.current;
    request.current = getSyncStatusAction()
      .then(result => {
        setData(result);
        onBadgeChange({ sync: worst(result) });
      })
      .catch(() => undefined)
      .finally(() => { request.current = null; });
    return request.current;
  }

  const w = status;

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
