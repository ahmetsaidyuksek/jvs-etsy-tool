"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { AllPlan, AllResult } from "@/lib/sync-ops/all";
import { SYNC_ACTION_LABELS, SYNC_ACTION_ORDER, isSelectableItem, type SyncKind } from "@/lib/sync-ops/types";
import { applyAllSyncAction, planAllSyncAction } from "./actions";
import { PlanBody } from "./sync-plan-dialog";

const KIND_TITLES: Record<SyncKind, string> = {
  "sections-etsy": "Bölümler ↔ Etsy",
  "etsy-refs": "Etsy kargo / iade / hazırlık",
  "drive-folders": "Drive klasörleri",
  "profile-blank-mockups": "Boş mockuplar",
  "profile-media": "Sabit fotoğraf / video",
  designs: "Tasarım dosyaları",
  "generated-mockups": "Üretilen mockuplar",
};

function initialSelection(plan: AllPlan): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  for (const o of plan.outcomes) out[o.kind] = new Set(o.plan ? o.plan.items.filter(isSelectableItem).map((i) => i.id) : []);
  return out;
}

export function SyncAllButton({ disabledReason, label = "Hepsini senkron et" }: { disabledReason?: string | null; label?: string }) {
  const router = useRouter();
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
      if (res.data.failed > 0) toast.warning(`${res.data.applied} uygulandı, ${res.data.failed} başarısız.`);
      else toast.success(`Senkron tamamlandı: ${res.data.applied} öğe uygulandı.`);
      router.refresh();
    });
  }

  return (
    <>
      <span className="inline-flex flex-col items-start gap-1">
        <Button type="button" onClick={start} disabled={Boolean(disabledReason) || planning || applying}>
          <RefreshCw className={planning ? "animate-spin" : undefined} />
          {planning ? "Kontrol ediliyor…" : label}
        </Button>
        {disabledReason && <span className="text-xs text-muted-foreground">{disabledReason}</span>}
      </span>
      <Dialog open={open} onOpenChange={(o) => !applying && setOpen(o)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          {plan && !result && (
            <>
              <DialogHeader>
                <DialogTitle>Hepsini senkron et: ne değişecek?</DialogTitle>
                <DialogDescription>
                  Drive&apos;da bulunamayan dosyaların kayıtları veritabanından silinir (&quot;Veritabanından silinecek&quot; grubu; işaretini kaldırarak koruyabilirsiniz); Drive ve Etsy&apos;de hiçbir şey silinmez. Seçilenler güvenli sırayla uygulanır: bölümler, Drive klasörleri, dosyalar, Etsy referansları.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                {plan.outcomes.map((o) => {
                  const sel = selected[o.kind] ?? new Set<string>();
                  const changes = o.plan ? o.plan.items.filter(isSelectableItem).length : 0;
                  return (
                    <details key={o.kind} className="rounded-lg border" open={changes > 0 || o.error !== null}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-3 font-medium">
                        {KIND_TITLES[o.kind]}
                        {o.error ? (
                          <Badge variant="destructive">Kontrol edilemedi</Badge>
                        ) : (
                          <>
                            {SYNC_ACTION_ORDER.filter((a) => a !== "unchanged" && (o.plan?.counts[a] ?? 0) > 0).map((a) => (
                              <Badge key={a} variant="secondary">
                                {SYNC_ACTION_LABELS[a]}: {o.plan!.counts[a]}
                              </Badge>
                            ))}
                            {changes === 0 && <span className="text-xs font-normal text-muted-foreground">Değişiklik yok</span>}
                            {changes > 0 && (
                              <span className="ml-auto text-xs font-normal text-muted-foreground">
                                {sel.size}/{changes} seçili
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
                  İptal
                </Button>
                <Button type="button" onClick={apply} disabled={applying || total === 0}>
                  {applying ? "Uygulanıyor..." : `Uygula (${total})`}
                </Button>
              </DialogFooter>
            </>
          )}
          {plan && result && (
            <>
              <DialogHeader>
                <DialogTitle>Hepsini senkron et: sonuç</DialogTitle>
                <DialogDescription>
                  {result.applied} öğe uygulandı{result.failed > 0 ? `, ${result.failed} öğe başarısız` : ""}.
                </DialogDescription>
              </DialogHeader>
              <ul className="space-y-2 text-sm">
                {result.outcomes.map((o) => (
                  <li key={o.kind} className="rounded-lg border p-3">
                    <div className="font-medium">
                      {KIND_TITLES[o.kind]}
                      {o.result && <span className="ml-2 text-xs font-normal text-muted-foreground">{o.result.applied} uygulandı</span>}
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
                {result.outcomes.length === 0 && <li className="text-muted-foreground">Uygulanacak öğe seçilmedi.</li>}
              </ul>
              <DialogFooter>
                <Button type="button" onClick={() => setOpen(false)}>
                  Kapat
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
