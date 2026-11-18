"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SyncKind, SyncPlan, SyncResult } from "@/lib/sync-ops/types";
import { applySyncAction, planSyncAction } from "./actions";
import { SyncPlanDialog } from "./sync-plan-dialog";

type Props = {
  kind: SyncKind;
  label: string;
  /** Kapsam kimligi (ör. bölüm id); tür destekliyorsa yalnızca o kapsamı senkronlar. */
  scope?: string;
  /** Doluysa buton devre dışı kalır ve neden gösterilir. */
  disabledReason?: string | null;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
};

export function SyncButton({ kind, label, scope, disabledReason, variant = "outline", size }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<SyncPlan | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [planning, startPlanning] = useTransition();
  const [applying, startApplying] = useTransition();

  function start() {
    startPlanning(async () => {
      const res = await planSyncAction(kind, scope);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setPlan(res.data);
      setResult(null);
      setOpen(true);
    });
  }

  function apply(ids: string[]) {
    startApplying(async () => {
      const res = await applySyncAction(kind, scope, ids);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setResult(res.data);
      if (res.data.failed.length > 0) toast.warning(`${res.data.applied} uygulandı, ${res.data.failed.length} başarısız.`);
      else toast.success(`Senkron tamamlandı: ${res.data.applied} öğe uygulandı.`);
      router.refresh();
    });
  }

  return (
    <>
      <span className="inline-flex flex-col items-start gap-1">
        <Button type="button" variant={variant} size={size} onClick={start} disabled={Boolean(disabledReason) || planning || applying}>
          <RefreshCw className={planning ? "animate-spin" : undefined} />
          {planning ? "Plan hazırlanıyor..." : label}
        </Button>
        {disabledReason && <span className="text-xs text-muted-foreground">{disabledReason}</span>}
      </span>
      <SyncPlanDialog open={open} onOpenChange={setOpen} plan={plan} result={result} applying={applying} onApply={apply} />
    </>
  );
}
