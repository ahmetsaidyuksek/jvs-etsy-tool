"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useCallback, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, CircleAlert, CircleDashed, Loader2, MinusCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { syncAllListingsAction } from "@/app/(dashboard)/listings/actions";
import { syncSalesAction } from "@/app/(dashboard)/sales/actions";
import { Button } from "@/components/ui/button";
import { INTL_TAGS } from "@/lib/i18n/config";
import { useLocale, useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { SyncItemStatus, SyncStatusData, SyncStatusItem } from "@/lib/sync-ops/status";
import { cn } from "@/lib/utils";
import { getSyncStatusAction } from "./actions";
import { SyncAllButton } from "./sync-all-button";
import { SyncButton } from "./sync-button";

export const STATUS_TONE: Record<SyncItemStatus, string> = {
  ok: "text-emerald-600 dark:text-emerald-400",
  issues: "text-amber-600 dark:text-amber-400",
  error: "text-destructive",
  skipped: "text-muted-foreground",
  never: "text-muted-foreground",
};

function StatusIcon({ status }: { status: SyncItemStatus }) {
  const cls = cn("size-4 shrink-0", STATUS_TONE[status]);
  if (status === "ok") return <CheckCircle2 className={cls} />;
  if (status === "issues") return <AlertTriangle className={cls} />;
  if (status === "error") return <CircleAlert className={cls} />;
  if (status === "skipped") return <MinusCircle className={cls} />;
  return <CircleDashed className={cls} />;
}

export function useRelativeTime() {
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

/** Etsy'den yalnizca okuyan senkronlar (ilanlar, satislar): tek tik, onizleme yok. */
function ReadButton({ id, disabled, onDone }: { id: "listings" | "sales"; disabled: boolean; onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          if (id === "listings") {
            const r = await syncAllListingsAction();
            if (!r.ok) return void toast.error(r.error);
            toast.success(t("syncPanel.listingsDone", { created: r.summary.created, updated: r.summary.updated }));
          } else {
            const r = await syncSalesAction();
            if (!r.ok) return void toast.error(r.error);
            toast.success(t("sales2.synced", { orders: r.data.orders }));
          }
          router.refresh();
          onDone();
        })
      }
      data-testid={`sync-run-${id}`}
    >
      {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("syncPanel.run")}
    </Button>
  );
}

function detailOf(it: SyncStatusItem, t: ReturnType<typeof useT>): string {
  if (it.status === "error") return it.error ?? t("syncPanel.status.error");
  if (it.status === "issues" && it.pending > 0) return t("syncCenter.pending", { count: it.pending });
  if (it.warnings > 0) return t("syncCenter.warnings", { count: it.warnings });
  return "";
}

function Row({ it, compact, onDone }: { it: SyncStatusItem; compact: boolean; onDone: () => void }) {
  const t = useT();
  const rel = useRelativeTime();
  const reason = it.ready ? null : t(it.needs === "etsy" ? "syncCenter.requires.etsy" : "syncCenter.requires.drive");
  const detail = detailOf(it, t);
  return (
    <li className={cn("flex items-center gap-3", compact ? "px-2.5 py-2" : "p-4")} data-testid={`sync-item-${it.id}`}>
      <StatusIcon status={it.status} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-snug">{t(`syncPanel.items.${it.id}.name` as TranslationKey)}</p>
        {!compact && <p className="text-xs text-muted-foreground">{t(`syncPanel.items.${it.id}.desc` as TranslationKey)}</p>}
        <p className="text-[11px] text-muted-foreground">
          <span className={STATUS_TONE[it.status]}>{t(`syncPanel.status.${it.status}` as TranslationKey)}</span>
          {it.lastAt ? <> · {rel(it.lastAt)}</> : null}
          {it.trigger === "cron" ? <> · {t("syncPanel.nightly")}</> : null}
          {detail ? <> · {detail}</> : null}
          {reason ? <> · {reason}</> : null}
        </p>
      </div>
      <div className="shrink-0">
        {it.id === "listings" || it.id === "sales" ? (
          <ReadButton id={it.id} disabled={!it.ready} onDone={onDone} />
        ) : (
          <SyncButton kind={it.id} label={t("syncPanel.check")} size="sm" disabledReason={reason ? " " : null} onDone={onDone} />
        )}
      </div>
    </li>
  );
}

/** Tum senkronlarin listesi. `compact`: ust cubuk paneli; degilse Ayarlar > Senkron (aciklamali, gece kontrolu ve ortam bilgisiyle). */
export function SyncStatusList({ data, compact = false, onReload }: { data: SyncStatusData; compact?: boolean; onReload: () => void }) {
  const t = useT();
  const rel = useRelativeTime();
  const reason = !data.etsy ? t("syncCenter.requires.etsy") : !data.drive ? t("syncCenter.requires.drive") : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SyncAllButton label={t("syncPanel.checkAll")} size="sm" disabledReason={reason} onDone={onReload} />
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldCheck className="size-3.5 shrink-0" />
          {t("syncPanel.safety")}
        </p>
      </div>
      <ul className={cn("divide-y rounded-xl border bg-card")} data-testid="sync-status-list">
        {data.items.map((it) => (
          <Row key={it.id} it={it} compact={compact} onDone={onReload} />
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {data.nightlyAt ? t("syncPanel.nightlyLast", { time: rel(data.nightlyAt) }) : t("syncCenter.nightly.none")}
        {!compact && !data.cronOk ? ` · ${t("syncPanel.cronMissing")}` : ""}
      </p>
    </div>
  );
}

/** Durumu sunucudan yukleyip listeler (Ayarlar > Senkron). */
export function SyncStatusSection({ initial }: { initial: SyncStatusData }) {
  const [data, setData] = useState(initial);
  const reload = useCallback(() => {
    getSyncStatusAction().then(setData, () => undefined);
  }, []);
  return <SyncStatusList data={data} onReload={reload} />;
}
