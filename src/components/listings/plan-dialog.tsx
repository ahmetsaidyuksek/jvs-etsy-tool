"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { previewPushPlanAction } from "@/app/(dashboard)/listings/actions";
import type { PlanRequest, PushPlan } from "@/lib/sync/push";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";

export type PlanTarget = { id: string; label: string };
type Entry = { state: "loading" } | { state: "error"; error: string } | { state: "done"; plan: PushPlan };

function sizeText(n: number | null, t: TFunction): string {
  if (n == null) return t("planDlg.sizeUnknown");
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function RequestView({ r }: { r: PlanRequest }) {
  const t = useT();
  const fields = r.body.kind === "form" || r.body.kind === "multipart" ? Object.entries(r.body.fields) : [];
  return (
    <div className="rounded-md border bg-muted/30 p-2 text-xs">
      <p className="font-mono break-all">
        <span className="mr-2 rounded bg-primary/10 px-1.5 py-0.5 font-semibold">{r.method}</span>
        {r.path}
        {r.query && Object.keys(r.query).length > 0 ? `?${new URLSearchParams(r.query).toString()}` : ""}
        {r.read && <span className="ml-2 text-muted-foreground">{t("planDlg.read")}</span>}
      </p>
      {r.note && <p className="mt-1 text-muted-foreground">{r.note}</p>}
      {r.body.kind === "form" && <p className="mt-1 text-muted-foreground">{t("planDlg.bodyForm")}</p>}
      {r.body.kind === "json" && <p className="mt-1 text-muted-foreground">{t("planDlg.bodyJson")}</p>}
      {r.body.kind === "multipart" && (
        <p className="mt-1">
          {t("planDlg.file")} <strong>{r.body.file.filename}</strong> · {r.body.file.contentType} · {sizeText(r.body.file.size, t)}
        </p>
      )}
      {fields.length > 0 && (
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {fields.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-muted-foreground">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.body.kind === "json" && (
        <pre className="mt-1 max-h-48 overflow-auto rounded bg-background p-2">{JSON.stringify(r.body.json, null, 2)}</pre>
      )}
    </div>
  );
}

function PlanView({ plan }: { plan: PushPlan }) {
  const t = useT();
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <strong>{plan.title}</strong> — {plan.isNew ? t("planDlg.newDraft") : t("planDlg.updateListing", { id: plan.etsyListingId ?? "" })} · {t("planDlg.personalization")}{" "}
        {plan.personalization.mode === "none" ? t("planDlg.persNone") : t("planDlg.persMulti")}
      </p>
      {plan.errors.length > 0 && (
        <ul className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
          {plan.errors.map((e, i) => (
            <li key={i} className="flex gap-2">
              <XCircle className="mt-0.5 size-4 shrink-0" /> {e}
            </li>
          ))}
        </ul>
      )}
      {plan.warnings.length > 0 && (
        <ul className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
          {plan.warnings.map((w, i) => (
            <li key={i} className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}
            </li>
          ))}
        </ul>
      )}
      {plan.steps.map((s, i) => (
        <div key={s.id} className="space-y-1.5">
          <p className="text-sm font-medium">
            {i + 1}. {s.title}
            {s.skipped && <span className="ml-2 font-normal text-muted-foreground">— {s.skipped}</span>}
          </p>
          {s.notes.map((n, k) => (
            <p key={k} className="text-xs text-muted-foreground">
              {n}
            </p>
          ))}
          {s.requests.map((r, k) => (
            <RequestView key={k} r={r} />
          ))}
          {s.alternatives.length > 0 && (
            <div className="space-y-1.5 border-l-2 pl-2">
              <p className="text-xs font-medium">{t("planDlg.fallback")}</p>
              {s.alternatives.map((r, k) => (
                <RequestView key={k} r={r} />
              ))}
            </div>
          )}
        </div>
      ))}
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">{t("planDlg.rawJson")}</summary>
        <pre className="mt-1 max-h-72 overflow-auto rounded bg-muted p-2">{JSON.stringify(plan, null, 2)}</pre>
      </details>
    </div>
  );
}

export function PlanDialog({
  open,
  onOpenChange,
  targets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: PlanTarget[];
}) {
  const t = useT();
  const [entries, setEntries] = useState<Record<string, Entry>>({});

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setEntries({});
      // Eszamanlilik 1: istekler sirayla (Etsy hiz siniri)
      for (const target of targets) {
        if (cancelled) return;
        let entry: Entry;
        try {
          const res = await previewPushPlanAction(target.id);
          entry = res.ok ? { state: "done", plan: res.plan } : { state: "error", error: res.error };
        } catch {
          entry = { state: "error", error: t("planDlg.networkError") };
        }
        if (cancelled) return;
        setEntries((prev) => ({ ...prev, [target.id]: entry }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("planDlg.title")}</DialogTitle>
          <DialogDescription>
            {t("planDlg.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          {targets.map((target) => {
            const e = entries[target.id];
            return (
              <section key={target.id} className="space-y-2 rounded-lg border p-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {!e || e.state === "loading" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : e.state === "error" || !e.plan.ok ? (
                    <XCircle className="size-4 text-destructive" />
                  ) : (
                    <CheckCircle2 className="size-4 text-emerald-600" />
                  )}
                  {target.label}
                </h3>
                {e?.state === "error" && <p className="text-sm text-destructive">{e.error}</p>}
                {e?.state === "done" && <PlanView plan={e.plan} />}
              </section>
            );
          })}
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>{t("planDlg.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
