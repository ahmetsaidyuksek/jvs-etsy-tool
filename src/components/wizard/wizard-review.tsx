"use client";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useEffect, useRef, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, ListChecks, Plus, Search, Send, XCircle } from "lucide-react";
import { PushDialog, type PushTarget } from "@/components/bulk/push-dialog";
import { notifyDraftsSentAction } from "@/app/(dashboard)/new-product/actions";
import { PlanDialog } from "@/components/listings/plan-dialog";
import { ReadinessBadge } from "@/components/readiness/readiness-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ETSY_BULK_PUSH_DISABLED_MESSAGE,
  ETSY_BULK_PUSH_ENABLED,
  ETSY_WRITES_DISABLED_MESSAGE,
  ETSY_WRITES_ENABLED,
} from "@/lib/etsy/write-guard";
import { useT } from "@/lib/i18n/client";
import { buildListingsHref } from "@/lib/listings/filters";
import { resolveTemplate } from "@/lib/templates/listing-template";
import type { WizardListingRow } from "@/lib/wizard/listings";
import { WIZARD_PATH, stepHref, type WizardState } from "@/lib/wizard/state";

/** 4. adim: yayina hazirlik ozeti, "Dry run" ve Etsy'ye taslak olarak gonderim (mevcut toplu gonderim penceresi). */
export function WizardReview({ rows, state, connected }: { rows: WizardListingRow[]; state: WizardState; connected: boolean }) {
  const t = useT();
  const router = useRouter();
  const [pushTargets, setPushTargets] = useState<PushTarget[] | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  // Bu oturumda basariyla gonderilenler (sunucu verisi yenilenene kadar rozet icin)
  const [sentNow, setSentNow] = useState<Set<string>>(new Set());
  const base = useMemo<WizardState>(() => ({ ...state, listings: rows.map((r) => r.id), auto: false }), [state, rows]);
  const [auto, setAuto] = useState(false);
  const sentInRun = useRef(0);

  const blocked = rows.filter((r) => r.readiness.applicable && r.readiness.errors > 0);
  const sendable = rows.filter((r) => !(r.readiness.applicable && r.readiness.errors > 0));
  const withWarnings = sendable.filter((r) => r.readiness.warnings > 0).length;
  const isSent = (r: WizardListingRow) => sentNow.has(r.id) || r.syncStatus === "synced";
  const sentCount = rows.filter(isSent).length;

  const pushBlocked = !ETSY_WRITES_ENABLED || !ETSY_BULK_PUSH_ENABLED || !connected;
  const pushTitle = !ETSY_WRITES_ENABLED
    ? ETSY_WRITES_DISABLED_MESSAGE
    : !ETSY_BULK_PUSH_ENABLED
      ? ETSY_BULK_PUSH_DISABLED_MESSAGE
      : !connected
        ? t("wizard.review.notConnected")
        : undefined;

  // "Kaydet ve Etsy'ye taslak gonder" ile gelindiyse: hazir, henuz gonderilmemis TASLAKLAR onaysiz gonderilir (yayinlanmaz).
  const autoDone = useRef(false);
  useEffect(() => {
    if (!state.auto || autoDone.current || pushBlocked) return;
    autoDone.current = true;
    const drafts = rows.filter((r) => r.state === "draft" && r.syncStatus !== "synced" && !(r.readiness.applicable && r.readiness.errors > 0));
    if (drafts.length === 0) return;
    const id = setTimeout(() => {
      sentInRun.current = 0;
      setAuto(true);
      setPushTargets(drafts.map((r) => ({ id: r.id, sku: r.sku, title: r.title, state: r.state })));
    }, 0);
    return () => clearTimeout(id);
  }, [state.auto, rows, pushBlocked]);

  function openPush() {
    setAuto(false);
    sentInRun.current = 0;
    // Kritik sorunu olan ilanlar gonderilmez (sunucu da ayni kontrolu yapar)
    setPushTargets(
      sendable.map((r) => ({ id: r.id, sku: r.sku, title: r.title, state: r.state })),
    );
  }

  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 py-6 text-sm">
          <p className="font-medium">{t("wizard.review.empty")}</p>
          <p className="text-muted-foreground">{t("wizard.text.emptyHint")}</p>
          <Link href={stepHref(base, "mockup")} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft /> {t("wizard.back.mockup")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  const listingsHref = buildListingsHref({ ids: rows.map((r) => r.id) });
  const done = sentCount > 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("wizard.review.summaryTitle")}</CardTitle>
          <CardDescription>{t("wizard.review.safety")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm tabular-nums sm:grid-cols-4" data-testid="review-summary">
            <div>
              <dt className="text-muted-foreground">{t("wizard.review.total")}</dt>
              <dd className="text-lg font-semibold">{rows.length}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("wizard.review.sendable")}</dt>
              <dd className="text-lg font-semibold text-emerald-700 dark:text-emerald-400">{sendable.length}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("wizard.review.blocked")}</dt>
              <dd className={blocked.length > 0 ? "text-lg font-semibold text-destructive" : "text-lg font-semibold"}>{blocked.length}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("wizard.review.warnings")}</dt>
              <dd className="text-lg font-semibold">{withWarnings}</dd>
            </div>
          </dl>

          {!connected && (
            <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {t("wizard.review.notConnected")}{" "}
                <Link href="/settings" className="underline underline-offset-4">
                  {t("mockupFlow.goToSettings")}
                </Link>
              </span>
            </p>
          )}
          {blocked.length > 0 && (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <XCircle className="mt-0.5 size-4 shrink-0" />
              {t("wizard.review.blockedHint", { count: blocked.length })}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={openPush} disabled={pushBlocked || sendable.length === 0} title={pushTitle}>
              <Send /> {t("wizard.review.send", { count: sendable.length })}
            </Button>
            <Button type="button" variant="outline" onClick={() => setPlanOpen(true)} title={t("wizard.review.planTitle")}>
              <Search /> {t("wizard.review.plan")}
            </Button>
            <Link href={stepHref(base, "text")} className={buttonVariants({ variant: "ghost" })}>
              <ArrowLeft /> {t("wizard.back.text")}
            </Link>
          </div>
        </CardContent>
      </Card>

      {done && (
        <Card className="border-primary/40" data-testid="wizard-done">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-primary" /> {t("wizard.done.title", { count: sentCount })}
            </CardTitle>
            <CardDescription>{t("wizard.done.description")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link href={listingsHref} className={buttonVariants()}>
              <ListChecks /> {t("wizard.done.viewListings")}
            </Link>
            <Link href={WIZARD_PATH} className={buttonVariants({ variant: "outline" })}>
              <Plus /> {t("wizard.done.another")}
            </Link>
          </CardContent>
        </Card>
      )}

      <ul className="space-y-2">
        {rows.map((r) => {
          const resolvedTitle = resolveTemplate(r.title, { ...r.ctx, title: "" }).text;
          const hasErrors = r.readiness.applicable && r.readiness.errors > 0;
          return (
            <li key={r.id} className="space-y-2 rounded-xl border bg-card p-3" data-testid="review-row">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/listings/${r.id}`} className="font-mono text-sm font-medium underline-offset-4 hover:underline">
                  {r.sku || r.id}
                </Link>
                {r.profileName && <span className="text-xs text-muted-foreground">{r.profileName}</span>}
                <span className="min-w-0 flex-1 truncate text-sm" title={resolvedTitle}>
                  {resolvedTitle || <span className="text-destructive">{t("wizard.text.titleRequired")}</span>}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {t("wizard.text.images", { count: r.imageCount })} · {t("wizard.text.tagCount", { count: r.tags.length, max: 13 })}
                </span>
                {isSent(r) && (
                  <Badge variant="default">
                    <CheckCircle2 /> {t("wizard.review.sent")}
                  </Badge>
                )}
                {hasErrors && <Badge variant="destructive">{t("wizard.review.notSent")}</Badge>}
                <ReadinessBadge result={r.readiness} />
              </div>
              {r.readiness.items.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {r.readiness.items.map((i) => (
                    <li key={i.id} className={i.level === "error" ? "flex flex-wrap items-center gap-1.5 text-destructive" : "flex flex-wrap items-center gap-1.5 text-amber-700 dark:text-amber-400"}>
                      {i.level === "error" ? <XCircle className="size-3.5 shrink-0" /> : <AlertTriangle className="size-3.5 shrink-0" />}
                      <span>{i.message}</span>
                      {i.fix && (
                        <Link href={i.fix.href} className="underline underline-offset-4">
                          {i.fix.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <PlanDialog
        open={planOpen}
        onOpenChange={setPlanOpen}
        targets={rows.map((r) => ({ id: r.id, label: r.sku || r.title || r.id }))}
      />

      <PushDialog
        open={pushTargets !== null}
        onOpenChange={(o) => {
          if (!o) {
            if (sentInRun.current > 0) void notifyDraftsSentAction(sentInRun.current);
            sentInRun.current = 0;
            setPushTargets(null);
            setAuto(false);
            router.replace(stepHref(base, "review"));
            router.refresh();
          }
        }}
        targets={pushTargets ?? []}
        unsavedCount={0}
        saving={false}
        onSaveFirst={() => undefined}
        onResult={(id, outcome) => {
          if (outcome.ok) {
            sentInRun.current++;
            setSentNow((prev) => new Set(prev).add(id));
          }
        }}
        autoStart={auto}
      />
    </div>
  );
}
