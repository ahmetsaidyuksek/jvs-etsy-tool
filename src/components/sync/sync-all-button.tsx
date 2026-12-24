"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AllPlan, AllResult } from "@/lib/sync-ops/all";
import { SYNC_ACTION_ORDER, isSelectableItem } from "@/lib/sync-ops/types";
import { useT } from "@/lib/i18n/client";
import { applyAllSyncAction, planAllSyncAction } from "./actions";
import { PlanBody } from "./sync-plan-dialog";

function initialSelection(plan: AllPlan): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  for (const o of plan.outcomes) out[o.kind] = new Set(o.plan ? o.plan.items.filter(isSelectableItem).map((i) => i.id) : []);
  return out;
}

export function SyncAllButton({ disabledReason, label, size, onDone }: { disabledReason?: string | null; label?: string; size?: "sm" | "default"; onDone?: () => void }) {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<AllPlan | null>(null);
  const [selected, setSelected] = useState<Record<string, Set<string>>>({});
  const [result, setResult] = useState<AllResult | null>(null);
  const [planning, startPlanning] = useTransition();
  const [applying, startApplying] = useTransition();

  function start() {
    startPlanning(async () => {
      const res = await planAllSyncAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setPlan(res.data);
      setSelected(initialSelection(res.data));
      setResult(null);
      setOpen(true);
      onDone?.();
    });
  }

  function toggle(kind: string, id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev[kind] ?? []);
      if (on) next.add(id);
      else next.delete(id);
      return { ...prev, [kind]: next };
    });
  }

  const total = Object.values(selected).reduce((n, s) => n + s.size, 0);

  function apply() {
    if (!plan) return;
    startApplying(async () => {
      const selections = plan.outcomes.map((o) => ({ kind: o.kind, ids: [...(selected[o.kind] ?? [])] })).filter((s) => s.ids.length > 0);
      const res = await applyAllSyncAction(selections);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setResult(res.data);
      if (res.data.failed > 0) toast.warning(t("syncUi.toastPartial", { applied: res.data.applied, failed: res.data.failed }));
      else toast.success(t("syncUi.toastDone", { applied: res.data.applied }));
      router.refresh();
      onDone?.();
    });
  }

  return (
    <>
      <span className="inline-flex flex-col items-start gap-1">
        <Button type="button" size={size} onClick={start} busy={planning || applying} disabled={Boolean(disabledReason) || planning || applying}>
          <RefreshCw className={planning ? "animate-spin" : undefined} />
          {planning ? t("syncUi.checking") : (label ?? t("syncUi.all.defaultLabel"))}
        </Button>
        {disabledReason && <span className="text-xs text-muted-foreground">{disabledReason}</span>}
      </span>
      <Dialog open={open} onOpenChange={(o) => !applying && setOpen(o)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          {plan && !result && (
            <>
              <DialogHeader>
                <DialogTitle>{t("syncUi.all.title")}</DialogTitle>
                <DialogDescription>
                  {t("syncUi.all.description")}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                {plan.outcomes.map((o) => {
                  const sel = selected[o.kind] ?? new Set<string>();
                  const changes = o.plan ? o.plan.items.filter(isSelectableItem).length : 0;
                  return (
                    <details key={o.kind} className="rounded-lg border" open={changes > 0 || o.error !== null}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-3 font-medium">
                        {t(`syncUi.kind.${o.kind}`)}
                        {o.error ? (
                          <Badge variant="destructive">{t("syncUi.all.checkFailed")}</Badge>
                        ) : (
                          <>
                            {SYNC_ACTION_ORDER.filter((a) => a !== "unchanged" && (o.plan?.counts[a] ?? 0) > 0).map((a) => (
                              <Badge key={a} variant="secondary">
                                {t(`syncUi.action.${a}`)}: {o.plan!.counts[a]}
                              </Badge>
                            ))}
                            {changes === 0 && <span className="text-xs font-normal text-muted-foreground">{t("syncUi.all.noChanges")}</span>}
                            {changes > 0 && (
                              <span className="ml-auto text-xs font-normal text-muted-foreground">
                                {t("syncUi.all.selectedCount", { selected: sel.size, total: changes })}
                              </span>
                            )}
                          </>
                        )}
                      </summary>
                      <div className="space-y-3 border-t p-3">
                        {o.error && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">{o.error}</p>}
                        {o.plan && <PlanBody plan={o.plan} selected={sel} onToggle={(id, on) => toggle(o.kind, id, on)} disabled={applying} />}
                      </div>
                    </details>
                  );
                })}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={applying}>
                  {t("syncUi.cancel")}
                </Button>
                <Button type="button" onClick={apply} busy={applying} disabled={applying || total === 0}>
                  {applying ? t("syncUi.applying") : t("syncUi.applyAll", { total })}
                </Button>
              </DialogFooter>
            </>
          )}
          {plan && result && (
            <>
              <DialogHeader>
                <DialogTitle>{t("syncUi.all.resultTitle")}</DialogTitle>
                <DialogDescription>
                  {result.failed > 0
                    ? t("syncUi.resultDescFailed", { applied: result.applied, failed: result.failed })
                    : t("syncUi.resultDesc", { applied: result.applied })}
                </DialogDescription>
              </DialogHeader>
              <ul className="space-y-2 text-sm">
                {result.outcomes.map((o) => (
                  <li key={o.kind} className="rounded-lg border p-3">
                    <div className="font-medium">
                      {t(`syncUi.kind.${o.kind}`)}
                      {o.result && <span className="ml-2 text-xs font-normal text-muted-foreground">{t("syncUi.all.itemApplied", { applied: o.result.applied })}</span>}
                    </div>
                    {o.error && <p className="mt-1 text-xs text-destructive">{o.error}</p>}
                    {o.result?.failed.map((f, i) => (
                      <p key={i} className="mt-1 text-xs text-destructive">
                        {f.label}: {f.error}
                      </p>
                    ))}
                    {o.result?.warnings.map((w, i) => (
                      <p key={i} className="mt-1 text-xs">
                        {w}
                      </p>
                    ))}
                  </li>
                ))}
                {result.outcomes.length === 0 && <li className="text-muted-foreground">{t("syncUi.all.nothingSelected")}</li>}
              </ul>
              <DialogFooter>
                <Button type="button" onClick={() => setOpen(false)}>
                  {t("syncUi.close")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
