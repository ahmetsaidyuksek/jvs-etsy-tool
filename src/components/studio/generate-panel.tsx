"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Eraser, Loader2, Sparkles, Square, Trash2 } from "lucide-react";
import { deleteImagesAction, generateImageAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { IMAGE_MODELS, IMAGE_SIZES, imageCost, supportsSize, type ImageSize } from "@/lib/studio/pricing";
import { ASPECT_RATIOS, VARIANTS, type Variant } from "@/lib/studio/prompt-core";
import type { PromptDTO, StudioImageDTO, StudioSettings } from "@/lib/studio/service";
import { cn } from "@/lib/utils";

export const VARIANT_DOT: Record<string, string> = { dark: "bg-white border-neutral-400", light: "bg-neutral-900", neutral: "bg-neutral-400" };

/** Kucuk resim karti (studyo gorseli) */
export function StudioThumb({ img, checked, onCheck, size = 280 }: { img: StudioImageDTO; checked?: boolean; onCheck?: (v: boolean) => void; size?: number }) {
  const t = useT();
  const bgClass = img.background === "black" ? "bg-neutral-900" : img.background === "none" ? "bg-[repeating-conic-gradient(#ddd_0_25%,#fff_0_50%)] bg-[length:16px_16px]" : img.background === "magenta" ? "bg-fuchsia-500" : "bg-white";
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card", checked && "ring-2 ring-primary")} data-testid="studio-thumb">
      <div className={cn("relative aspect-square", bgClass)}>
        {img.hasFile ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/studio/thumb/${img.id}?size=${size}`} alt={img.promptTitle} loading="lazy" className="size-full object-contain" />
        ) : (
          <div className="flex size-full items-center justify-center p-3 text-center text-xs text-destructive">{img.error ?? t("studio.gen.failed")}</div>
        )}
        {onCheck && img.hasFile && (
          <span className="absolute top-2 left-2 rounded bg-background/90 p-0.5">
            <Checkbox checked={!!checked} onCheckedChange={(v) => onCheck(v === true)} aria-label={img.promptTitle} />
          </span>
        )}
      </div>
      <div className="space-y-1 p-2 text-xs">
        <p className="line-clamp-1 font-medium">{img.promptTitle || "—"}</p>
        <div className="flex flex-wrap items-center gap-1">
          <span className={cn("inline-block size-2.5 rounded-full border", VARIANT_DOT[img.variant] ?? "bg-muted")} />
          <span>{t(`studio.variant.${img.variant}` as never)}</span>
          {img.background === "none" && <Badge variant="outline">PNG</Badge>}
          {img.sampleLabel && <Badge variant="secondary" className="max-w-28 truncate" title={img.sampleLabel}>{img.sampleLabel}</Badge>}
          {img.status === "exported" && <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">{t("studio.clean.exported")}</Badge>}
          <span className="ml-auto text-muted-foreground tabular-nums">{img.imageSize} · ${img.costUsd.toFixed(3)}</span>
        </div>
      </div>
    </div>
  );
}

/** Tasarim uret: secilen prompt'lar x varyantlar, Gemini gorsel modeliyle sirayla uretilir ve Drive'a kaydedilir. */
export function GeneratePanel({
  prompts,
  images,
  settings,
  configured,
  driveConnected,
  preselected,
  spent,
}: {
  prompts: PromptDTO[];
  images: StudioImageDTO[];
  settings: StudioSettings;
  configured: boolean;
  driveConnected: boolean;
  preselected: string[];
  spent: { total: number; images: number };
}) {
  const t = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set(preselected.length ? preselected : []));
  const [model, setModel] = useState(settings.imageModel);
  const [size, setSize] = useState<ImageSize>(settings.imageSize);
  const [aspect, setAspect] = useState(settings.aspectRatio);
  const [variants, setVariants] = useState<Set<Variant>>(new Set(["dark", "light"]));
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, failed: 0 });
  const stopRef = useRef(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [withSamples, setWithSamples] = useState(true);

  const usable = prompts.filter((p) => p.status !== "archived");
  // Is sirasi: once prompt'un tum varyant sablonlari, sonra (kisisellestirmeli ise) her varyant icin ornek isimli surumler
  const jobs = useMemo(
    () =>
      usable
        .filter((p) => selected.has(p.id))
        .flatMap((p) => {
          const vs = VARIANTS.filter((v) => variants.has(v));
          const base = vs.map((v) => ({ p, v, sample: null as number | null }));
          const samples = withSamples && p.sampleCount > 0 ? vs.flatMap((v) => Array.from({ length: p.sampleCount }, (_, i) => ({ p, v, sample: i as number | null }))) : [];
          return [...base, ...samples];
        }),
    [usable, selected, variants, withSamples],
  );
  const sampleJobs = jobs.filter((j) => j.sample !== null).length;
  const hasPersonal = usable.some((p) => selected.has(p.id) && p.sampleCount > 0);
  const effSize: ImageSize = supportsSize(model, size) ? size : "1K";
  const estimate = jobs.length * imageCost(model, effSize);

  async function run() {
    if (jobs.length === 0) return;
    stopRef.current = false;
    setRunning(true);
    setProgress({ done: 0, total: jobs.length, failed: 0 });
    let failed = 0;
    for (let i = 0; i < jobs.length; i++) {
      if (stopRef.current) break;
      const { p, v, sample } = jobs[i];
      const r = await generateImageAction({ promptId: p.id, variant: v, imageModel: model, imageSize: effSize, aspectRatio: aspect as (typeof ASPECT_RATIOS)[number], sample });
      if (!r.ok) {
        failed++;
        toast.error(`${p.title || p.keyword} (${t(`studio.variant.${v}` as never)}${sample !== null ? ` #${sample + 1}` : ""}): ${r.error}`);
        if (/GEMINI_API_KEY|anahtar|key/i.test(r.error)) break;
      }
      setProgress({ done: i + 1, total: jobs.length, failed });
      router.refresh();
    }
    setRunning(false);
    toast.success(t("studio.gen.done", { count: jobs.length - failed }));
  }

  function removePicked() {
    if (!window.confirm(t("studio.gen.confirmDelete", { count: picked.size }))) return;
    void deleteImagesAction([...picked]).then((r) => {
      if (!r.ok) return void toast.error(r.error);
      setPicked(new Set());
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {!configured && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("studio.noKey")}</p>}
      {!driveConnected && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("studio.noDrive")}</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>{t("studio.gen.pickPrompts")}</CardTitle>
            <CardDescription>
              {t("studio.gen.pickHint")}{" "}
              <Link href="/studyo/prompt" className="text-primary underline-offset-4 hover:underline">
                {t("nav.items.prompts")}
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {usable.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("studio.prompt.empty")}</p>
            ) : (
              <>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(usable.filter((p) => p.status === "new").map((p) => p.id)))}>
                    {t("studio.gen.selectNew")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                    {t("brand.colors.selectNone")}
                  </Button>
                </div>
                <ul className="max-h-[28rem] space-y-1 overflow-y-auto pr-1">
                  {usable.map((p) => (
                    <li key={p.id}>
                      <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 text-sm", selected.has(p.id) && "border-primary/60 bg-primary/5")}>
                        <Checkbox checked={selected.has(p.id)} onCheckedChange={(v) => setSelected((prev) => { const n = new Set(prev); if (v === true) n.add(p.id); else n.delete(p.id); return n; })} className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{p.title || p.keyword}</span>
                          {p.imageCount > 0 && <span className="ml-2 text-xs text-emerald-600">{t("studio.prompt.generated", { count: p.imageCount })}</span>}
                          {p.placeholders.length > 0 && (
                            <span className="ml-2 font-mono text-[11px] text-primary">
                              {p.placeholders.join(" · ")} · {t("studio.gen.samplesN", { count: p.sampleCount })}
                            </span>
                          )}
                          <span className="line-clamp-2 block text-xs text-muted-foreground">{p.prompt}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="xl:sticky xl:top-20 xl:self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" /> {t("studio.gen.options")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>{t("studio.gen.model")}</Label>
              <SingleSelect value={model} onChange={setModel} options={IMAGE_MODELS.map((m) => ({ value: m.id, label: `${m.nickname} — ${m.id}` }))} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>{t("studio.gen.size")}</Label>
                <SingleSelect value={size} onChange={(v) => setSize(v as ImageSize)} options={IMAGE_SIZES.map((s) => ({ value: s, label: supportsSize(model, s) ? `${s} · $${imageCost(model, s).toFixed(3)}` : `${s} (—)` }))} />
              </div>
              <div className="space-y-1.5">
                <Label>{t("studio.gen.aspect")}</Label>
                <SingleSelect value={aspect} onChange={setAspect} options={ASPECT_RATIOS.map((a) => ({ value: a, label: a }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t("studio.gen.variants")}</Label>
              {VARIANTS.map((v) => (
                <label key={v} className="flex items-start gap-2 text-sm">
                  <Checkbox checked={variants.has(v)} onCheckedChange={(c) => setVariants((prev) => { const n = new Set(prev); if (c === true) n.add(v); else n.delete(v); return n; })} className="mt-0.5" />
                  <span>
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className={cn("inline-block size-2.5 rounded-full border", VARIANT_DOT[v])} /> {t(`studio.variant.${v}`)}
                    </span>
                    <span className="block text-xs text-muted-foreground">{t(`studio.variantHint.${v}`)}</span>
                  </span>
                </label>
              ))}
            </div>
            {hasPersonal && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={withSamples} onCheckedChange={(c) => setWithSamples(c === true)} className="mt-0.5" />
                <span>
                  <span className="font-medium">{t("studio.gen.withSamples")}</span>
                  <span className="block text-xs text-muted-foreground">{t("studio.gen.withSamplesHint")}</span>
                </span>
              </label>
            )}
            <div className="rounded-lg bg-muted/50 p-2.5 text-sm">
              <p>{t("studio.gen.jobs", { prompts: selected.size, images: jobs.length })}</p>
              {sampleJobs > 0 && <p className="text-xs text-muted-foreground">{t("studio.gen.jobsSplit", { templates: jobs.length - sampleJobs, samples: sampleJobs })}</p>}
              <p className="font-semibold">{t("studio.gen.estimate", { usd: estimate.toFixed(3) })}</p>
              {effSize !== size && <p className="text-xs text-amber-600">{t("studio.gen.sizeFallback")}</p>}
              <p className="text-xs text-muted-foreground">{t("studio.gen.spent", { usd: spent.total.toFixed(2), count: spent.images })}</p>
            </div>
            {running ? (
              <div className="space-y-2">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                </div>
                <p className="text-xs tabular-nums">{t("studio.gen.progress", { done: progress.done, total: progress.total, failed: progress.failed })}</p>
                <Button variant="outline" className="w-full" onClick={() => (stopRef.current = true)}>
                  <Square /> {t("studio.gen.stop")}
                </Button>
              </div>
            ) : (
              <Button className="w-full" disabled={!configured || !driveConnected || jobs.length === 0} onClick={() => void run()} data-testid="studio-generate">
                {running ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("studio.gen.run", { count: jobs.length })}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">{t("studio.gen.note")}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{t("studio.gen.recent")}</h2>
        <span className="text-sm text-muted-foreground">({images.length})</span>
        <Button size="sm" variant="ghost" className="ml-auto text-destructive" disabled={picked.size === 0} onClick={removePicked}>
          <Trash2 /> {t("ctlg.delete")} ({picked.size})
        </Button>
        <Link href="/studyo/temizle" className={buttonVariants({ size: "sm", variant: "outline" })}>
          <Eraser /> {t("nav.items.clean")}
        </Link>
      </div>
      {images.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("studio.gen.noImages")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
          {images.map((img) => (
            <StudioThumb key={img.id} img={img} checked={picked.has(img.id)} onCheck={(v) => setPicked((prev) => { const n = new Set(prev); if (v) n.add(img.id); else n.delete(img.id); return n; })} />
          ))}
        </div>
      )}
    </div>
  );
}
