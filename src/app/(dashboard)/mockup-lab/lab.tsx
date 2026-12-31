"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Columns2, Download, ImagePlus, Move, RotateCcw, ScanLine, Shirt, SlidersHorizontal, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/client";
import { clamp01 } from "@/lib/mockups/geometry";
import { controls, natural, presetNames, presets, selectedPreset, type Finish } from "./fabric";
import { downloadPrint, downloadSize } from "./download";
import { printFabric } from "./render-fabric";
import { copy } from "./copy";
import { current, decode, detect, type Fit, type Photo } from "./images";

function Source({ design = false, photo, onPick }: {
  design?: boolean; photo: Photo | null; onPick: (photo: Photo) => void;
}) {
  const d = copy[useLocale()];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const Icon = design ? ImagePlus : Shirt;
  const label = design ? d.art : d.blank;
  return <div className="min-w-0">
    <label className="flex h-full cursor-pointer items-center gap-3 rounded-xl border border-dashed bg-card p-3 transition hover:border-primary focus-within:ring-2 focus-within:ring-primary">
      <input type="file" className="sr-only" aria-label={label} disabled={busy}
        accept={design ? "image/png" : "image/jpeg,image/png,image/webp"}
        onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setError("");
          setBusy(true);
          try { onPick(await decode(file, design)); }
          catch (err) { setError(err instanceof Error && err.message === "empty" ? d.empty : d.invalid); }
          finally { setBusy(false); }
        }}/>
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        {photo ? <Check className="size-5"/> : <Icon className="size-5"/>}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-medium">{label}</strong>
        <span className="block truncate text-xs text-muted-foreground">{busy ? d.loading : photo?.name ?? (design ? d.artType : d.photoType)}</span>
      </span>
      {photo ? <span className="text-xs font-medium text-primary">{d.replace}</span> : <Upload className="size-4 text-muted-foreground"/>}
    </label>
    {error && <p role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
  </div>;
}

export function Slider({ label, value, min, max, unit = "%", change }: {
  label: string; value: number; min: number; max: number; unit?: string; change: (v: number) => void;
}) {
  return <label className="block space-y-1 text-sm">
    <span className="flex justify-between gap-2">{label}<span className="tabular-nums text-muted-foreground">{value}{unit}</span></span>
    <input className="block w-full cursor-pointer accent-primary" type="range" aria-label={label}
      min={min} max={max} value={value} onChange={e => change(e.target.valueAsNumber)}/>
  </label>;
}

function FinishPanel({ finish, setFinish, disabled }: {
  finish: Finish; setFinish: (finish: Finish) => void; disabled: boolean;
}) {
  const d = copy[useLocale()];
  const selected = selectedPreset(finish);
  return <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 disabled:opacity-60">
    <div className="flex items-center justify-between gap-1">
      <h2 className="flex items-center gap-2 font-semibold"><SlidersHorizontal className="size-4 text-primary"/>{d.finish}</h2>
      {!selected && <span className="text-xs text-muted-foreground">{d.custom}</span>}
      <Button size="icon-sm" variant="ghost" aria-label={d.resetFinish} title={d.resetFinish} onClick={() => setFinish(natural)}><RotateCcw/></Button>
    </div>
    <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label={d.finish}>
      {presetNames.map(name => <button key={name} type="button"
        className="cursor-pointer rounded-md py-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm"
        aria-pressed={selected === name} onClick={() => setFinish(presets[name])}>
        {d[name]}
      </button>)}
    </div>
    {controls.map(key => <Slider key={key} min={0} max={key === "saturation" ? 150 : 100} label={d[key]} value={finish[key]}
      change={value => setFinish({ ...finish, [key]: value })}/>)}
  </fieldset>;
}

export function MockupLab() {
  const d = copy[useLocale()];
  const [blank, setBlank] = useState<Photo | null>(null);
  const [art, setArt] = useState<Photo | null>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [failed, setFailed] = useState(false);
  const [finish, setFinish] = useState<Finish>(natural);
  const [compare, setCompare] = useState(false);
  const baseline = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const enabled = !!(blank && art && fit);

  useEffect(() => {
    if (!blank || !fit) return;
    const frame = requestAnimationFrame(() => {
      if (!canvas.current) return;
      try {
        if (art) {
          printFabric(canvas.current, blank, art, fit, finish);
        } else current(canvas.current, blank, null, fit);
        setFailed(false);
      } catch { setFailed(true); }
    });
    return () => cancelAnimationFrame(frame);
  }, [blank, art, fit, finish, compare]);

  useEffect(() => {
    if (!compare || !blank || !art || !fit) return;
    const frame = requestAnimationFrame(() => {
      if (!baseline.current) return;
      try { current(baseline.current, blank, art, fit); }
      catch { setFailed(true); }
    });
    return () => cancelAnimationFrame(frame);
  }, [compare, blank, art, fit]);

  function patch(delta: Partial<Fit>) {
    setFit(prev => prev && { ...prev, ...delta });
  }

  return <div className="mx-auto max-w-[1400px] space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1.5">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="size-4"/>{d.back}</Link>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">Mockup Lab</h1>
        <p className="text-sm text-muted-foreground">{d.local}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {blank && <span className="text-xs tabular-nums text-muted-foreground">{downloadSize(blank)} px</span>}
        <Button busy={saving} disabled={!enabled || failed} onClick={async () => {
          if (!blank || !art || !fit || saving) return;
          setSaving(true);
          setExportError(false);
          try { await downloadPrint(blank, art, fit, finish); }
          catch { setExportError(true); }
          finally { setSaving(false); }
        }}><Download/>{d.download}</Button>
      </div>
    </header>
    {exportError && <p role="alert" className="text-sm text-destructive">{d.exportFailed}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Source photo={blank} onPick={photo => { const initial = detect(photo); setExportError(false); setBlank(photo); setFit(initial); }}/>
      <Source design photo={art} onPick={photo => { setExportError(false); setArt(photo); }}/>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className={`min-w-0 space-y-3 rounded-2xl border bg-card p-3 ${enabled ? "[@media(min-height:640px)]:sticky top-14 z-10 shadow-sm lg:top-20" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="px-1 text-sm font-semibold">{d.preview}</h2>
          <Button variant={compare ? "default" : "outline"} size="sm" disabled={!enabled}
            aria-pressed={compare} onClick={() => setCompare(!compare)}><Columns2/>{d.compare}</Button>
        </div>
        <div className={compare ? "grid grid-cols-2 gap-2" : "grid grid-cols-1"}>
          {compare && <div className="min-w-0 space-y-2">
            <h3 className="text-center text-xs font-medium text-muted-foreground">{d.original}</h3>
            <div className="grid place-items-center overflow-hidden rounded-xl bg-muted/60">
              <canvas ref={baseline} aria-label={d.current} className="block max-h-[36svh] lg:max-h-[62vh] max-w-full rounded-lg"/>
            </div>
          </div>}
          <div className="min-w-0 space-y-2">
            {compare && <h3 className="text-center text-xs font-medium text-primary">{d.lab}</h3>}
            <div className="grid place-items-center overflow-hidden rounded-xl bg-muted/60">
          {!blank ? <div className="space-y-3 py-16 text-center text-sm text-muted-foreground">
            <Shirt className="mx-auto size-16 stroke-1 text-primary/60"/>{d.addPhoto}
          </div> :
          <canvas ref={canvas} tabIndex={enabled ? 0 : -1} aria-label={d.preview}
            className={`block max-h-[36svh] lg:max-h-[62vh] max-w-full rounded-lg outline-primary ${enabled ? "touch-none cursor-move" : ""}`}
            onPointerDown={e => {
              if (!enabled || !fit || !e.isPrimary) return;
              const rect = e.currentTarget.getBoundingClientRect();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX - fit.x * rect.width, y: e.clientY - fit.y * rect.height, id: e.pointerId };
            }}
            onPointerMove={e => {
              const start = drag.current;
              if (!start || e.pointerId !== start.id) return;
              const rect = e.currentTarget.getBoundingClientRect();
              patch({ x: clamp01((e.clientX - start.x) / rect.width), y: clamp01((e.clientY - start.y) / rect.height) });
            }}
            onLostPointerCapture={() => { drag.current = null; }}
            onKeyDown={e => {
              if (!fit || !enabled || !e.key.startsWith("Arrow")) return;
              e.preventDefault();
              const step = e.shiftKey ? 0.03 : 0.005;
              patch({ x: clamp01(fit.x + (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0)),
                y: clamp01(fit.y + (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0)) });
            }}/>}
            </div>
          </div>
        </div>
        {failed ? <p role="alert" className="text-sm text-destructive">{d.failed}</p> :
          <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            {enabled && <Move className="size-3.5 shrink-0"/>}{enabled ? d.drag : blank ? d.addArt : d.ready}
          </p>}
      </section>
      <aside className="space-y-4">
        <fieldset disabled={!enabled} className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 disabled:opacity-60">
          <div className="flex items-center justify-between gap-1">
            <h2 className="flex items-center gap-2 font-semibold"><ScanLine className="size-4 text-primary"/>{d.placement}</h2>
            <Button variant="ghost" size="sm" onClick={() => blank && setFit(detect(blank))}><RotateCcw/>{d.reset}</Button>
          </div>
          <Slider label={d.scale} value={fit?.scale ?? 100} min={10} max={200} change={scale => patch({ scale })}/>
          <Slider label={d.angle} value={fit?.angle ?? 0} min={-90} max={90} unit="°" change={angle => patch({ angle })}/>
          {fit?.fallback && <p className="text-xs text-muted-foreground">{d.fallback}</p>}
        </fieldset>
        <FinishPanel finish={finish} setFinish={setFinish} disabled={!enabled}/>
      </aside>
    </div>
  </div>;
}
