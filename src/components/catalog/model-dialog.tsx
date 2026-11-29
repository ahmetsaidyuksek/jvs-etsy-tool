"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createModelAction, updateModelAction } from "@/app/(dashboard)/katalog/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseSizeChartText, sizeChartToText } from "@/lib/brand-catalog/catalog";
import { AUDIENCE_SUGGESTIONS, KIND_SUGGESTIONS, type CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";

type Mode = { kind: "create"; brandId: string; brandName: string } | { kind: "edit"; model: CatalogStyle };

const splitSizes = (s: string) =>
  s
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Model ekleme / duzenleme penceresi: kod, ad, tur, kime, bedenler, olcu tablosu, kumas, kalip, ozellikler, bakim, not. */
export function ModelDialog({ mode, open, onOpenChange }: { mode: Mode; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const m = mode.kind === "edit" ? mode.model : null;
  const [code, setCode] = useState(m?.style ?? "");
  const [name, setName] = useState(m?.name ?? "");
  const [kind, setKind] = useState(m?.kind ?? "");
  const [audience, setAudience] = useState(m?.audience ?? "");
  const [sizes, setSizes] = useState(m ? m.sizes.join(", ") : "");
  const [chart, setChart] = useState(m ? sizeChartToText(m.sizeChart, m.sizes) : "");
  const [fabric, setFabric] = useState(m?.fabric ?? "");
  const [fit, setFit] = useState(m?.fit ?? "");
  const [features, setFeatures] = useState(m?.features ?? "");
  const [care, setCare] = useState(m?.care ?? "");
  const [notes, setNotes] = useState(m?.notes ?? "");

  const parsedChart = parseSizeChartText(chart);
  const chartLines = chart.split(/\r?\n/).filter((l) => l.trim()).length;

  function submit() {
    if (!name.trim()) return void toast.error(t("ctlg.model.nameRequired"));
    const input = {
      code,
      name,
      kind,
      audience,
      sizes: splitSizes(sizes),
      sizeChart: parsedChart,
      fabric,
      fit,
      features,
      care,
      notes,
    };
    start(async () => {
      const r = mode.kind === "create" ? await createModelAction(mode.brandId, input) : await updateModelAction(mode.model.key, input);
      if (!r.ok) return void toast.error(r.error);
      toast.success(mode.kind === "create" ? t("ctlg.model.created", { name: name.trim() }) : t("ctlg.model.updated"));
      onOpenChange(false);
      if (mode.kind === "create" && typeof r.data === "string") router.push(`/katalog?style=${encodeURIComponent(r.data)}`);
      else router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode.kind === "create" ? t("ctlg.model.addTitle", { brand: mode.brandName }) : t("ctlg.model.editTitle")}</DialogTitle>
          <DialogDescription>{t("ctlg.model.hint")}</DialogDescription>
        </DialogHeader>
        <datalist id="ctlg-kinds">
          {KIND_SUGGESTIONS.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <datalist id="ctlg-audiences">
          {AUDIENCE_SUGGESTIONS.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="m-code">{t("ctlg.model.code")}</Label>
            <Input id="m-code" value={code} maxLength={40} placeholder="1717" onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-name">{t("ctlg.model.name")} *</Label>
            <Input id="m-name" value={name} maxLength={80} placeholder={t("ctlg.model.namePh")} onChange={(e) => setName(e.target.value)} autoFocus data-testid="model-name" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="m-kind">{t("ctlg.model.kind")}</Label>
            <Input id="m-kind" list="ctlg-kinds" value={kind} maxLength={60} placeholder={t("ctlg.model.kindPh")} onChange={(e) => setKind(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-aud">{t("ctlg.model.audience")}</Label>
            <Input id="m-aud" list="ctlg-audiences" value={audience} maxLength={60} placeholder={t("ctlg.model.audiencePh")} onChange={(e) => setAudience(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="m-sizes">{t("ctlg.model.sizes")}</Label>
          <Input id="m-sizes" value={sizes} placeholder="S, M, L, XL, 2XL, 3XL" onChange={(e) => setSizes(e.target.value)} />
          <p className="text-xs text-muted-foreground">{t("ctlg.model.sizesHint", { count: splitSizes(sizes).length })}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="m-chart">{t("ctlg.model.chart")}</Label>
          <Textarea id="m-chart" rows={4} value={chart} placeholder={"S 18.25 26.625 16.25\nM 20.25 28 17.75"} onChange={(e) => setChart(e.target.value)} className="font-mono text-xs" />
          <p className="text-xs text-muted-foreground">{t("ctlg.model.chartHint", { ok: Object.keys(parsedChart).length, total: chartLines })}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="m-fabric">{t("brand.fabric")}</Label>
            <Input id="m-fabric" value={fabric} maxLength={500} placeholder="6.1 oz, 100% ring spun cotton" onChange={(e) => setFabric(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-fit">{t("brand.fit")}</Label>
            <Input id="m-fit" value={fit} maxLength={120} placeholder="Relaxed Fit" onChange={(e) => setFit(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="m-features">{t("brand.features")}</Label>
          <Textarea id="m-features" rows={2} value={features} maxLength={2000} onChange={(e) => setFeatures(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="m-care">{t("ctlg.model.care")}</Label>
          <Input id="m-care" value={care} maxLength={500} placeholder="Machine wash cold inside out, tumble dry low." onChange={(e) => setCare(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="m-notes">{t("ctlg.model.notes")}</Label>
          <Textarea id="m-notes" rows={2} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {t("st.drive.cancel")}
          </Button>
          <Button onClick={submit} disabled={pending || !name.trim()} data-testid="model-save">
            {mode.kind === "create" ? t("ctlg.model.create") : t("ctlg.model.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
