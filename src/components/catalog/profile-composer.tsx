"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useEffect, useMemo, useState } from "react";
import { MockupStatusTable } from "@/components/catalog/mockup-status-table";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, Crown, Loader2, Shirt } from "lucide-react";
import { createProfileFromModelsAction, previewProfileFromModelsAction } from "@/app/(dashboard)/catalog/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { STYLE_LABEL_MAX } from "@/lib/brand-catalog/multi-profile";
import type { ComposePreview } from "@/lib/brand-catalog/service";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { Crumbs, SwatchRow } from "./catalog-cards";

/** En buyuk beden secenekleri ("" = tum bedenler); cocuk bedenleri etkilenmez. */
const MAX_SIZE_CHOICES = ["X Large", "2X Large", "3X Large", ""] as const;

export type ComposerModel = {
  id: string;
  category: string;
  brand: string;
  code: string;
  name: string;
  defaultLabel: string;
  sizes: string[];
  colorCount: number;
  swatches: { name: string; hex: string | null }[];
  hasCosts: boolean;
  photos: number;
};

/**
 * Katalog -> Profil olustur: modelleri sec (ana model = ilk / tac), Style adlarini ver, canli kontrol raporu, olustur.
 * Profil yerel ve pasif olusur; Etsy'ye hicbir sey gonderilmez.
 */
export function ProfileComposer({ models, preselect }: { models: ComposerModel[]; preselect: string | null }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string[]>(preselect && models.some((m) => m.id === preselect) ? [preselect] : []);
  const [labels, setLabels] = useState<Record<string, string>>(() => Object.fromEntries(models.map((m) => [m.id, m.defaultLabel])));
  const [name, setName] = useState("");
  // En buyuk beden (bos = hepsi): normal profiller XL/2XL'e kadar, buyuk bedenler ayri (oversize) profilde
  const [maxSize, setMaxSize] = useState<string>("2X Large");
  // Cok modelde varsayilan birlesik duzen ("T-shirt / S"): ayni 400 sinirinda iki kat renk
  const [layout, setLayout] = useState<"combined" | "split">("combined");
  const [report, setReport] = useState<ComposePreview | null>(null);
  const [loading, setLoading] = useState(false);

  const entries = useMemo(() => picked.map((id) => ({ id, label: picked.length > 1 ? (labels[id] ?? "").slice(0, STYLE_LABEL_MAX) : "" })), [picked, labels]);
  const key = JSON.stringify([entries, maxSize, layout]);

  useEffect(() => {
    if (entries.length === 0) return;
    let alive = true;
    const h = setTimeout(() => {
      setLoading(true);
      void previewProfileFromModelsAction(entries, maxSize || null, layout).then((r) => {
        if (!alive) return;
        setLoading(false);
        if (r.ok) setReport(r.data);
        else toast.error(r.error);
      });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key, entries'in degerini temsil eder
  }, [key]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const makeMain = (id: string) => setPicked((p) => [id, ...p.filter((x) => x !== id)]);
  const groups = useMemo(() => {
    const g = new Map<string, ComposerModel[]>();
    for (const m of models) g.set(`${m.category} › ${m.brand}`, [...(g.get(`${m.category} › ${m.brand}`) ?? []), m]);
    return [...g.entries()];
  }, [models]);
  const shown = entries.length ? report : null;
  const blocked = !shown || shown.errors.length > 0 || loading;
  const photos = picked.reduce((a, id) => a + (models.find((m) => m.id === id)?.photos ?? 0), 0);

  function create() {
    start(async () => {
      const r = await createProfileFromModelsAction(entries, name, maxSize || null, layout);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("brand.actions.createProfileDone", { name: r.data.name }) + (r.data.linkedMockups ? " " + t("ctlg.sync.linked", { count: r.data.linkedMockups }) : ""));
      router.push(`/profiles/${r.data.id}`);
    });
  }

  return (
    <div className="space-y-5" data-testid="profile-composer">
      <Crumbs items={[{ label: t("ctlg.title"), href: "/catalog" }, { label: t("ctlg.multi.title") }]} />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("ctlg.multi.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("ctlg.multi.subtitle")}</p>
      </div>

      {models.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("ctlg.multi.noModels")}</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="space-y-4">
            {groups.map(([g, list]) => (
              <section key={g} className="space-y-2">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g}</h2>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                  {list.map((m) => {
                    const i = picked.indexOf(m.id);
                    const on = i >= 0;
                    return (
                      <li key={m.id} className={cn("rounded-xl border bg-card p-3 transition-colors", on && "border-primary bg-primary/5")} data-testid={`compose-model-${m.id}`}>
                        <button type="button" className="flex w-full items-start gap-2 text-left" onClick={() => toggle(m.id)} aria-pressed={on}>
                          <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "bg-background")}>{on && <Check className="size-3" />}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-mono text-xs text-muted-foreground">{m.code || "—"}</span>
                            <span className="block font-medium leading-tight">{m.name}</span>
                            <span className="block text-xs text-muted-foreground">{m.sizes.length ? `${m.sizes[0]}–${m.sizes[m.sizes.length - 1]}` : "—"} · {t("ctlg.multi.colorN", { count: m.colorCount })}</span>
                          </span>
                          {on && i === 0 && (
                            <Badge className="shrink-0" title={t("ctlg.multi.mainHint")}>
                              <Crown className="size-3" /> {t("ctlg.multi.main")}
                            </Badge>
                          )}
                        </button>
                        <div className="mt-2 flex items-center gap-2">
                          <SwatchRow swatches={m.swatches} total={m.colorCount} size="size-3.5" />
                        </div>
                        {on && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
                            {picked.length > 1 && (
                              <label className="flex items-center gap-1 text-xs">
                                {t("ctlg.multi.styleLabel")}
                                <Input className="h-7 w-32" value={labels[m.id] ?? ""} maxLength={STYLE_LABEL_MAX} onChange={(e) => setLabels((l) => ({ ...l, [m.id]: e.target.value }))} />
                              </label>
                            )}
                            {i > 0 && (
                              <Button size="xs" variant="outline" onClick={() => makeMain(m.id)}>
                                <Crown /> {t("ctlg.multi.makeMain")}
                              </Button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          <Card className="h-fit lg:sticky lg:top-20" data-testid="compose-report">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shirt className="size-4 text-primary" /> {t("ctlg.multi.check")}
                {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
              </CardTitle>
              <CardDescription>{picked.length === 0 ? t("ctlg.multi.pickHint") : picked.length === 1 ? (shown?.flexibleAxes?t("ctlg.flex.singleProfile"):t("ctlg.multi.single")) : t("ctlg.multi.multi", { count: picked.length })}</CardDescription>
            </CardHeader>
            {shown && (
              <CardContent className="space-y-3 text-sm">
                {shown.flexibleAxes ? <div className="space-y-1">{shown.flexibleAxes.map(a=><div className="text-xs" key={a.name}><strong>{a.name}</strong>: {a.values.join(", ")}</div>)}</div> : <><div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">{t("ctlg.multi.sizes", { count: shown.sizes.length })}</p>
                  <div className="flex flex-wrap gap-1">
                    {shown.sizes.map((s) => (
                      <span key={s} className="rounded border px-1.5 py-0.5 text-xs">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
                {picked.length > 1 && (
                  <div className="space-y-1">
                    <Label className="text-xs">{t("ctlg.multi.layout")}</Label>
                    <div className="flex flex-wrap gap-1" role="radiogroup" data-testid="compose-layout">
                      {(["combined", "split"] as const).map((l) => (
                        <button
                          key={l}
                          type="button"
                          role="radio"
                          aria-checked={layout === l}
                          onClick={() => setLayout(l)}
                          className={cn("rounded-md border px-2 py-0.5 text-xs", layout === l ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
                        >
                          {t(`ctlg.multi.layouts.${l}`)}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground">{t(`ctlg.multi.layoutHint.${layout}`)}</p>
                  </div>
                )}
                <div className="space-y-1">
                  <Label className="text-xs">{t("ctlg.multi.maxSize")}</Label>
                  <div className="flex flex-wrap gap-1" role="radiogroup" data-testid="compose-max-size">
                    {MAX_SIZE_CHOICES.map((m) => (
                      <button
                        key={m || "all"}
                        type="button"
                        role="radio"
                        aria-checked={maxSize === m}
                        onClick={() => setMaxSize(m)}
                        className={cn("rounded-md border px-2 py-0.5 text-xs", maxSize === m ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
                      >
                        {m || t("ctlg.multi.allSizes")}
                      </button>
                    ))}
                  </div>
                </div>
                </>}
                <p>
                  {!shown.flexibleAxes&&t("ctlg.multi.colors", { count: shown.colors.length })} · {t("ctlg.multi.products", { enabled: shown.enabled, total: shown.products, cap: shown.cap })}
                </p>
                {shown.droppedColors.length > 0 && (
                  <p className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400" data-testid="compose-dropped">
                    {t("ctlg.multi.dropped", { count: shown.droppedColors.length, limit: shown.colorLimit })}{" "}
                    <span className="text-muted-foreground">{shown.droppedColors.slice(0, 20).join(", ")}{shown.droppedColors.length > 20 ? "…" : ""}</span>
                  </p>
                )}
                {shown.gaps.some((g) => g.missingSizes.length || g.missingColors.length || g.closed) && (
                  <ul className="space-y-1.5 rounded-lg bg-muted/40 p-2 text-xs">
                    {shown.gaps.map((g) => (
                      <li key={g.label}>
                        <span className="font-medium">{g.label}</span>: {t("ctlg.multi.closed", { count: g.closed })}
                        {g.missingSizes.length > 0 && <span className="block text-muted-foreground">{t("ctlg.multi.missingSizes", { list: g.missingSizes.join(", ") })}</span>}
                        {g.missingColors.length > 0 && <span className="block text-muted-foreground">{t("ctlg.multi.missingColors", { list: g.missingColors.slice(0, 12).join(", ") + (g.missingColors.length > 12 ? "…" : "") })}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="space-y-2 rounded-lg border p-2 text-xs" data-testid="compose-mockups">
                  <p className="font-medium">{t("ctlg.mock.title")}</p>
                  {shown.mockups.map((m) => (
                    <div key={m.label} className="space-y-1">
                      {shown.mockups.length > 1 && <p className="font-medium">{m.label}</p>}
                      <MockupStatusTable rows={m.rows} compact />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{t("ctlg.multi.photos", { count: photos })}</p>
                {shown.errors.map((e) => (
                  <p key={e} className="flex items-start gap-1.5 text-xs text-destructive">
                    <AlertTriangle className="size-3.5 shrink-0" /> {t(`ctlg.multi.err.${e}` as TranslationKey)}
                  </p>
                ))}
                {shown.warnings.map((w) => (
                  <p key={w} className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="size-3.5 shrink-0" /> {t(`ctlg.multi.warn.${w}` as TranslationKey)}
                  </p>
                ))}
                {shown.errors.length === 0 && (
                  <p className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-3.5" /> {t("ctlg.multi.ok")}
                  </p>
                )}
                <div className="space-y-1 border-t pt-3">
                  <Label htmlFor="mp-name">{t("ctlg.multi.name")}</Label>
                  <Input id="mp-name" value={name} maxLength={72} placeholder={t("ctlg.multi.namePh")} onChange={(e) => setName(e.target.value)} />
                </div>
                <Button className="w-full" busy={pending} disabled={blocked || pending} onClick={create} data-testid="compose-create">
                  {pending ? <Loader2 className="animate-spin" /> : <Shirt />} {t("ctlg.multi.create")}
                </Button>
                <p className="text-xs text-muted-foreground">{t("ctlg.multi.createHint")}</p>
              </CardContent>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
