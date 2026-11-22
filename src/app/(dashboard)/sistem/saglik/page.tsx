import { connection } from "next/server";
import { Suspense } from "react";
import { AlertTriangle, CheckCircle2, CircleAlert, MinusCircle, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SyncAllButton } from "@/components/sync/sync-all-button";
import { SyncButton } from "@/components/sync/sync-button";
import { requireSession } from "@/lib/auth";
import { isDriveConnected, isEtsyConnected } from "@/lib/sync-ops/connections";
import { ETSY_KINDS } from "@/lib/sync-ops/health-check";
import { getLatestRuns, type SyncRunRow } from "@/lib/sync-ops/run-store";
import { ALL_SYNC_ORDER } from "@/lib/sync-ops/all";
import type { SyncKind } from "@/lib/sync-ops/types";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import type { TFunction } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

const INTL_LOCALE: Record<Locale, string> = { tr: "tr-TR", en: "en-US", de: "de-DE" };

function formatTime(d: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d);
}

const STATUS_STYLE: Record<string, string> = {
  ok: "bg-secondary text-secondary-foreground",
  issues: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  error: "bg-destructive/10 text-destructive",
  skipped: "border-border text-muted-foreground",
};

function StatusIcon({ status }: { status: string }) {
  const cls = "size-3";
  if (status === "ok") return <CheckCircle2 className={cls} />;
  if (status === "issues") return <AlertTriangle className={cls} />;
  if (status === "error") return <CircleAlert className={cls} />;
  return <MinusCircle className={cls} />;
}

function runDetail(run: SyncRunRow, t: TFunction): string {
  const s = run.summary;
  if (run.status === "skipped") return s.skipped ? t(`syncCenter.skipped.${s.skipped}` as TranslationKey) : "";
  if (run.status === "error") return s.error ?? "";
  if (run.phase === "apply") {
    const parts = [t("syncCenter.applied", { applied: s.applied ?? 0 })];
    if ((s.failed ?? 0) > 0) parts.push(t("syncCenter.failed", { failed: s.failed ?? 0 }));
    return parts.join(" · ");
  }
  const parts = [s.pending > 0 ? t("syncCenter.pending", { count: s.pending }) : t("syncCenter.clean")];
  if (s.warnings > 0) parts.push(t("syncCenter.warnings", { count: s.warnings }));
  return parts.join(" · ");
}

function KindRow({ kind, run, t, locale, reason }: { kind: SyncKind; run: SyncRunRow | undefined; t: TFunction; locale: Locale; reason: string | null }) {
  const name = t(`syncCenter.kinds.${kind}.name` as TranslationKey);
  const description = t(`syncCenter.kinds.${kind}.description` as TranslationKey);
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center" data-testid={`sync-row-${kind}`}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">{name}</h3>
          {run ? (
            <Badge variant="outline" className={cn("gap-1", STATUS_STYLE[run.status] ?? STATUS_STYLE.skipped)}>
              <StatusIcon status={run.status} />
              {t(`syncCenter.status.${run.status}` as TranslationKey)}
            </Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
        <p className="text-xs text-muted-foreground">
          {run ? (
            <>
              {t("syncCenter.lastRun")}: {formatTime(run.startedAt, locale)} · {t(`syncCenter.phase.${run.phase === "apply" ? "apply" : "check"}` as TranslationKey)} ·{" "}
              {t(`syncCenter.trigger.${run.trigger === "cron" ? "cron" : "manual"}` as TranslationKey)}
              {runDetail(run, t) ? ` · ${runDetail(run, t)}` : ""}
            </>
          ) : (
            t("syncCenter.never")
          )}
        </p>
      </div>
      <div className="shrink-0">
        <SyncButton kind={kind} label={t("syncCenter.check")} disabledReason={reason} />
      </div>
    </li>
  );
}

async function SyncCenterContent() {
  // Veritabani her istekte okunur.
  await connection();
  await requireSession();
  const [{ t, locale }, runs, etsy, drive] = await Promise.all([getT(), getLatestRuns(), isEtsyConnected(), isDriveConnected()]);
  const nightly = [...runs.values()].filter((r) => r.trigger === "cron").sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
  const cronOk = Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 16);
  const etsyReason = etsy ? null : t("syncCenter.requires.etsy");
  const driveReason = drive ? null : t("syncCenter.requires.drive");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("syncCenter.title")}</CardTitle>
          <CardDescription>{t("syncCenter.subtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-start gap-3">
            <SyncAllButton label={t("syncCenter.checkAll")} disabledReason={etsyReason ?? driveReason} />
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            {t("syncCenter.safety")}
          </p>
        </CardContent>
      </Card>

      <ul className="divide-y rounded-xl border bg-card" data-testid="sync-kinds">
        {ALL_SYNC_ORDER.map((kind) => (
          <KindRow key={kind} kind={kind} run={runs.get(kind)} t={t} locale={locale} reason={ETSY_KINDS.includes(kind) ? etsyReason : driveReason} />
        ))}
      </ul>

      <div className="grid gap-4 md:grid-cols-2">
        <Card size="sm">
          <CardHeader>
            <CardTitle>{t("syncCenter.nightly.title")}</CardTitle>
            <CardDescription>{t("syncCenter.nightly.description")}</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {nightly ? t("syncCenter.nightly.last", { time: formatTime(nightly.startedAt, locale) }) : t("syncCenter.nightly.none")}
          </CardContent>
        </Card>
        <Card size="sm" id="ortam">
          <CardHeader>
            <CardTitle>{t("syncCenter.environment.title")}</CardTitle>
            <CardDescription>{t("syncCenter.environment.hint")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2 text-sm">
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{t("syncCenter.environment.cronSecret")}</code>
            <Badge variant="outline" className={cn("gap-1", cronOk ? STATUS_STYLE.ok : STATUS_STYLE.issues)}>
              {cronOk ? <CheckCircle2 className="size-3" /> : <AlertTriangle className="size-3" />}
              {cronOk ? t("syncCenter.environment.set") : t("syncCenter.environment.missing")}
            </Badge>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Fallback() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function SyncCenterPage() {
  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <Suspense fallback={<Fallback />}>
        <SyncCenterContent />
      </Suspense>
    </div>
  );
}
