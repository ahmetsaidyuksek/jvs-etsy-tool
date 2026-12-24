"use client";

import { usePendingFeedback } from "@/lib/ux/pending";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { pushListingAction } from "@/app/(dashboard)/listings/actions";
import { useT } from "@/lib/i18n/client";

export type PushTarget = {
  /** Veritabani kimligi */
  id: string;
  sku: string;
  title: string;
  state: string;
};

type Outcome = { ok: boolean; error?: string };

// Etsy hiz siniri ve kopya riskine karsi eszamanlilik 1
const CONCURRENCY = 1;

export function PushDialog({
  open,
  onOpenChange,
  targets,
  unsavedCount,
  saving,
  onSaveFirst,
  onResult,
  autoStart = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: PushTarget[];
  /** Secili satirlar arasinda kaydedilmemis olanlarin sayisi */
  unsavedCount: number;
  saving: boolean;
  onSaveFirst: () => void;
  onResult: (id: string, outcome: Outcome) => void;
  /** Acilinca onay beklemeden gonderime basla (yalnizca taslak hedeflerle kullanilir: "Liste uret" akisi) */
  autoStart?: boolean;
}) {
  const t = useT();
  const [phase, setPhase] = useState<"confirm" | "running" | "done">("confirm");
  usePendingFeedback(phase === "running");
  const [runIds, setRunIds] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, Outcome>>({});
  const [cancelled, setCancelled] = useState(false);
  const cancelRef = useRef(false);

  const byId = new Map(targets.map((t) => [t.id, t]));
  const activeCount = targets.filter((t) => t.state === "active").length;

  const finished = runIds.filter((id) => results[id]).length;
  const errored = runIds.filter((id) => results[id] && !results[id].ok).length;
  const failedIds = Object.entries(results)
    .filter(([, r]) => !r.ok)
    .map(([id]) => id);

  async function run(ids: string[]) {
    cancelRef.current = false;
    setCancelled(false);
    setRunIds(ids);
    setResults((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    });
    setPhase("running");

    let cursor = 0;
    async function worker() {
      while (!cancelRef.current) {
        const index = cursor++;
        if (index >= ids.length) return;
        const id = ids[index];
        let outcome: Outcome;
        try {
          const res = await pushListingAction(id);
          outcome = res.ok ? { ok: true } : { ok: false, error: res.error };
        } catch {
          outcome = { ok: false, error: t("bulk.push.networkError") };
        }
        setResults((prev) => ({ ...prev, [id]: outcome }));
        onResult(id, outcome);
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    setCancelled(cancelRef.current);
    setPhase("done");
  }

  // Otomatik baslat: pencere acilip onay asamasindayken bir kez
  const autoFired = useRef(false);
  useEffect(() => {
    if (!open) {
      autoFired.current = false;
      return;
    }
    if (!autoStart || autoFired.current || phase !== "confirm" || unsavedCount > 0 || targets.length === 0) return;
    autoFired.current = true;
    const ids = targets.map((x) => x.id);
    const id = setTimeout(() => void run(ids), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoStart, phase, unsavedCount, targets]);

  function handleOpenChange(o: boolean) {
    if (phase === "running") return; // calisirken kapatilamaz; once iptal edilmeli
    if (!o) {
      setPhase("confirm");
      setResults({});
      setRunIds([]);
      setCancelled(false);
    }
    onOpenChange(o);
  }

  const total = runIds.length;
  const pct = total === 0 ? 0 : Math.round((finished / total) * 100);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg" showCloseButton={phase !== "running"}>
        <DialogHeader>
          <DialogTitle>{t("bulk.push.title")}</DialogTitle>
          <DialogDescription>
            {phase === "confirm"
              ? t("bulk.push.confirm", { count: targets.length })
              : phase === "running"
                ? t("bulk.push.running")
                : cancelled
                  ? t("bulk.push.cancelled")
                  : t("bulk.push.done")}
          </DialogDescription>
        </DialogHeader>

        {phase === "confirm" && unsavedCount > 0 && (
          <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {t("bulk.push.unsaved", { count: unsavedCount })}
            </p>
            <Button size="sm" onClick={onSaveFirst} busy={saving} disabled={saving}>
              {saving && <Loader2 className="animate-spin" />} {t("bulk.push.saveFirst")}
            </Button>
          </div>
        )}

        {phase === "confirm" && unsavedCount === 0 && (
          <div className="space-y-2 text-sm">
            <p>
              {t("bulk.push.draftNote")} {activeCount > 0 && t("bulk.push.activeNote", { count: activeCount })}
            </p>
          </div>
        )}

        {phase !== "confirm" && (
          <div className="space-y-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-sm tabular-nums">
              {t("bulk.push.progress", { finished, total, errored })}
            </p>
            {failedIds.length > 0 && (
              <ul className="max-h-60 space-y-1.5 overflow-y-auto rounded-lg border p-2 text-sm">
                {failedIds.map((id) => (
                  <li key={id} className="flex gap-2">
                    <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    <span className="min-w-0">
                      <span className="font-medium">{byId.get(id)?.sku || byId.get(id)?.title}</span>
                      <span className="block break-words text-muted-foreground">{results[id]?.error}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {phase === "done" && failedIds.length === 0 && !cancelled && (
              <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="size-4" /> {t("bulk.push.allSent")}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          {phase === "confirm" && (
            <>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                {t("bulk.cancel")}
              </Button>
              <Button disabled={unsavedCount > 0 || targets.length === 0} onClick={() => void run(targets.map((t) => t.id))}>
                <Send /> {t("bulk.push.send", { count: targets.length })}
              </Button>
            </>
          )}
          {phase === "running" && (
            <Button
              variant="outline"
              disabled={cancelled}
              onClick={() => {
                cancelRef.current = true;
                setCancelled(true);
              }}
            >
              {cancelled ? t("bulk.push.cancelling") : t("bulk.push.cancel")}
            </Button>
          )}
          {phase === "done" && (
            <>
              {failedIds.length > 0 && (
                <Button variant="outline" onClick={() => void run(failedIds)}>
                  {t("bulk.push.retry", { count: failedIds.length })}
                </Button>
              )}
              <Button onClick={() => handleOpenChange(false)}>{t("bulk.close")}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
