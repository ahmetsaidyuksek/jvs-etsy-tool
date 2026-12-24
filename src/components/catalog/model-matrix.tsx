"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useMemo, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { setModelCostsAction, setModelUnavailableAction } from "@/app/(dashboard)/catalog/actions";
import { SingleSelect } from "@/components/profiles/multi-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { COLOR_ORDERS, comboKey, sortColors, type ColorOrder } from "@/lib/brand-catalog/model-core";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Model sayfasi: beden basina bos urun maliyeti (USD). */
export function ModelCosts({ style }: { style: CatalogStyle }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(style.sizes.map((s) => [s, style.costs?.[s] !== undefined ? String(style.costs[s]) : ""])));
  const dirty = style.sizes.some((s) => (vals[s] ?? "") !== (style.costs?.[s] !== undefined ? String(style.costs[s]) : ""));
  function save() {
    const costs: Record<string, number> = {};
    for (const s of style.sizes) {
      const n = Number((vals[s] ?? "").replace(",", "."));
      if ((vals[s] ?? "").trim() && Number.isFinite(n) && n >= 0) costs[s] = n;
    }
    start(async () => {
      const r = await setModelCostsAction(style.key, costs);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.costs.saved"));
      router.refresh();
    });
  }
  if (style.sizes.length === 0) return null;
  return (
    <Card data-testid="model-costs">
      <CardHeader>
        <CardTitle>{t("ctlg.costs.title")}</CardTitle>
        <CardDescription>{t("ctlg.costs.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-end gap-2">
        {style.sizes.map((s) => (
          <label key={s} className="flex flex-col gap-1 text-xs font-medium">
            {s}
            <span className="inline-flex items-center gap-1">
              <span className="text-muted-foreground">$</span>
              <Input className="h-8 w-20" inputMode="decimal" value={vals[s] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [s]: e.target.value }))} />
            </span>
          </label>
        ))}
        <Button size="sm" busy={pending} disabled={pending || !dirty} onClick={save}>
          <Save /> {t("st.save")}
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * Beden x renk kombinasyonlari: isaretli = var. Hucreye, beden basligina (tum sutun) ya da renk adina (tum satir) tiklayinca
 * degisir ve aninda kaydedilir. Kapali kombinasyonlar profilde ve ilanda otomatik kapatilir.
 */
export function ModelMatrix({ style, colors }: { style: CatalogStyle; colors: SharedColorDTO[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [order, setOrder] = useState<ColorOrder>("alpha");
  const [off, setOff] = useState<Set<string>>(new Set(style.unavailable ?? []));
  const rows = useMemo(() => sortColors(colors, order), [colors, order]);
  if (style.sizes.length === 0 || colors.length === 0) return null;

  function commit(next: Set<string>) {
    setOff(next);
    start(async () => {
      const r = await setModelUnavailableAction(style.key, [...next]);
      if (!r.ok) {
        toast.error(r.error);
        setOff(new Set(style.unavailable ?? []));
      }
      router.refresh();
    });
  }
  const toggle = (keys: string[]) => {
    const allOn = keys.every((k) => !off.has(k));
    const n = new Set(off);
    for (const k of keys) {
      if (allOn) n.add(k);
      else n.delete(k);
    }
    commit(n);
  };
  const total = style.sizes.length * colors.length;

  return (
    <Card data-testid="model-matrix">
      <CardHeader>
        <CardTitle>
          {t("ctlg.matrix.title")} <span className="text-sm font-normal text-muted-foreground">{t("ctlg.matrix.count", { on: total - off.size, total })}</span>
        </CardTitle>
        <CardDescription>{t("ctlg.matrix.hint")}</CardDescription>
        <div className="pt-1">
          <SingleSelect className="w-44" value={order} onChange={(v) => setOrder(v as ColorOrder)} options={COLOR_ORDERS.map((o) => ({ value: o, label: t(`ctlg.order.${o}`) }))} />
        </div>
      </CardHeader>
      <CardContent>
        <div className="max-h-[32rem] overflow-auto rounded-lg border">
          <table className="text-sm">
            <thead className="sticky top-0 z-10 bg-card">
              <tr>
                <th className="sticky left-0 bg-card px-2 py-1.5 text-left text-xs font-medium text-muted-foreground">{t("brand.colors.title")}</th>
                {style.sizes.map((s) => (
                  <th key={s} className="px-1 py-1.5">
                    <button type="button" disabled={pending} className="rounded px-1.5 py-0.5 text-xs font-semibold hover:bg-muted" title={t("ctlg.matrix.toggleSize", { size: s })} onClick={() => toggle(colors.map((c) => comboKey(s, c.id)))}>
                      {s}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t">
                  <th className="sticky left-0 bg-card px-2 py-1 text-left font-normal">
                    <button type="button" disabled={pending} className="flex items-center gap-2 rounded px-1 hover:bg-muted" title={t("ctlg.matrix.toggleColor", { color: c.name })} onClick={() => toggle(style.sizes.map((s) => comboKey(s, c.id)))}>
                      <span className="size-3.5 shrink-0 rounded-full border" style={{ background: c.hex ?? "#ccc" }} />
                      <span className="whitespace-nowrap">{c.name}</span>
                    </button>
                  </th>
                  {style.sizes.map((s) => {
                    const k = comboKey(s, c.id);
                    const on = !off.has(k);
                    return (
                      <td key={s} className="px-1 py-1 text-center">
                        <button
                          type="button"
                          disabled={pending}
                          aria-pressed={on}
                          aria-label={`${c.name} ${s}`}
                          onClick={() => toggle([k])}
                          className={cn("size-6 rounded border text-xs transition-colors", on ? "border-primary bg-primary/15 text-primary" : "bg-muted text-muted-foreground line-through")}
                          data-testid="matrix-cell"
                        >
                          {on ? "✓" : "–"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
