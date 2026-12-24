"use client";

import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";
import {
  SYNC_ACTION_ORDER,
  isSelectableItem,
  type SyncPlan,
  type SyncResult,
} from "@/lib/sync-ops/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: SyncPlan | null;
  result: SyncResult | null;
  applying: boolean;
  onApply: (itemIds: string[]) => void;
};

export function SyncPlanDialog({ open, onOpenChange, plan, result, applying, onApply }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => !applying && onOpenChange(o)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {plan &&
          (result ? (
            <ResultView plan={plan} result={result} onClose={() => onOpenChange(false)} />
          ) : (
            // key: plan degisince secim durumu sifirlanir
            <PlanView
              key={plan.items.map((i) => i.id).join("|")}
              plan={plan}
              applying={applying}
              onApply={onApply}
              onCancel={() => onOpenChange(false)}
            />
          ))}
      </DialogContent>
    </Dialog>
  );
}

function PlanView({
  plan,
  applying,
  onApply,
  onCancel,
}: {
  plan: SyncPlan;
  applying: boolean;
  onApply: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(plan.items.filter(isSelectableItem).map((i) => i.id)));
  const selectableCount = plan.items.filter(isSelectableItem).length;

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("syncUi.planTitle", { title: plan.title })}</DialogTitle>
        <DialogDescription>
          {plan.counts.delete > 0
            ? t("syncUi.descWithDelete")
            : t("syncUi.descNoDelete")}
        </DialogDescription>
      </DialogHeader>

      <PlanBody plan={plan} selected={selected} onToggle={toggle} disabled={applying} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={applying}>
          {t("syncUi.cancel")}
        </Button>
        <Button type="button" onClick={() => onApply([...selected])} busy={applying} disabled={applying || selected.size === 0}>
          {applying ? t("syncUi.applying") : t("syncUi.apply", { selected: selected.size, total: selectableCount })}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Plan govdesi: sayac rozetleri, uyarilar ve eylem gruplari (secim disaridan kontrol edilir). */
export function PlanBody({
  plan,
  selected,
  onToggle,
  disabled,
}: {
  plan: SyncPlan;
  selected: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  disabled: boolean;
}) {
  const t = useT();
  const groups = useMemo(
    () => SYNC_ACTION_ORDER.map((a) => ({ action: a, items: plan.items.filter((i) => i.action === a) })).filter((g) => g.items.length > 0),
    [plan],
  );
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {SYNC_ACTION_ORDER.filter((a) => plan.counts[a] > 0).map((a) => (
          <Badge key={a} variant={a === "unchanged" ? "outline" : "secondary"}>
            {t(`syncUi.action.${a}`)}: {plan.counts[a]}
          </Badge>
        ))}
        {plan.items.length === 0 && <span className="text-muted-foreground">{t("syncUi.noItems")}</span>}
      </div>

      {plan.warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          {plan.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}

      <div className="space-y-4">
        {groups.map((g) => (
          <section key={g.action} className="space-y-1.5">
            <h3 className="text-sm font-semibold text-muted-foreground">
              {t(`syncUi.action.${g.action}`)} ({g.items.length})
            </h3>
            <ul className="divide-y rounded-lg border">
              {g.items.map((it) => {
                const selectable = isSelectableItem(it);
                return (
                  <li key={it.id} className="flex items-start gap-2.5 p-2.5">
                    {selectable ? (
                      <Checkbox
                        className="mt-0.5"
                        checked={selected.has(it.id)}
                        onCheckedChange={(v) => onToggle(it.id, Boolean(v))}
                        disabled={disabled}
                        aria-label={it.label}
                      />
                    ) : (
                      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-medium">{it.label}</div>
                      {it.detail && <div className="text-xs text-muted-foreground">{it.detail}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

    </>
  );
}

function ResultView({ plan, result, onClose }: { plan: SyncPlan; result: SyncResult; onClose: () => void }) {
  const t = useT();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("syncUi.resultTitle", { title: plan.title })}</DialogTitle>
        <DialogDescription>
          {result.failed.length > 0
            ? t("syncUi.resultDescFailed", { applied: result.applied, failed: result.failed.length })
            : t("syncUi.resultDesc", { applied: result.applied })}
        </DialogDescription>
      </DialogHeader>
      {result.failed.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs">
          {result.failed.map((f, i) => (
            <li key={i}>
              <span className="font-medium">{f.label}:</span> {f.error}
            </li>
          ))}
        </ul>
      )}
      {result.warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          {result.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          {t("syncUi.close")}
        </Button>
      </DialogFooter>
    </>
  );
}
