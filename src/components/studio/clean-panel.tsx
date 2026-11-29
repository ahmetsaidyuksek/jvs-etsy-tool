"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Eraser, FolderUp, Loader2, Wand2 } from "lucide-react";
import { completeFileAction, prepareUploadAction } from "@/app/(dashboard)/tasarim-yukle/actions";
import { markExportedAction, removeBackgroundApiAction } from "@/app/(dashboard)/studyo/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SingleSelect } from "@/components/profiles/multi-select";
import { decodeImage, downloadBlob, encodePng, zipBlobs } from "@/lib/imgtrim/browser";
import { putFile } from "@/lib/uploads/browser";
import { useT } from "@/lib/i18n/client";
import { cleanupImage, DEFAULT_CLEANUP, type CleanupReport, type CleanupSettings } from "@/lib/studio/cleanup";
import { VARIANT_BG, VARIANT_INK, type Variant } from "@/lib/studio/prompt-core";
import type { StudioImageDTO } from "@/lib/studio/service";
import { cn } from "@/lib/utils";
import { StudioThumb } from "./generate-panel";

type Section = { id: string; name: string; code: string };

const safe = (v: string) => v.replace(/[\\/:*?"<>|]+/g, " ").trim();
const fileBase = (img: StudioImageDTO) => `${safe(img.promptTitle || "tasarim").slice(0, 50)} - ${img.variant}${img.sampleLabel ? ` - ${safe(img.sampleLabel)}` : ""}`;

/** Gorseli indirir ve tarayicida temizler (zemin anahtari, leke, kirpma). */
async function cleanOne(img: StudioImageDTO, s: CleanupSettings): Promise<{ blob: Blob; report: CleanupReport }> {
  const res = await fetch(`/api/studio/image/${img.id}`);
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`);
  const src = await decodeImage(await res.blob());
  const bg = VARIANT_BG[img.variant as Variant];
  const settings: CleanupSettings = { ...s, skipKey: img.background === "none" || s.skipKey, key: s.key ?? (bg ? bg.rgb : null) };
  const { image, report } = cleanupImage(src, settings);
  return { blob: await encodePng(image), report };
}

/** Tasarim temizle: yerel zemin kaldirma + leke + kirpma; istege bagli harici API; ZIP ya da bolume SKU olarak aktarma. */
export function CleanPanel({ images, sections, providers }: { images: StudioImageDTO[]; sections: Section[]; providers: string[] }) {
  const t = useT();
  const router = useRouter();
  const [s, setS] = useState<CleanupSettings>(DEFAULT_CLEANUP);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showExported, setShowExported] = useState(false);
  const [kind, setKind] = useState<"all" | "templates" | "samples">("all");
  const [preview, setPreview] = useState<{ id: string; url: string; report: CleanupReport } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");

  const list = useMemo(
    () => images.filter((i) => i.hasFile && (showExported || i.status !== "exported") && (kind === "all" || (kind === "samples" ? !!i.sampleLabel : !i.sampleLabel))),
    [images, showExported, kind],
  );
  const anySamples = images.some((i) => i.sampleLabel);
  const picked = list.filter((i) => selected.has(i.id));

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview.url)), [preview]);

  async function previewOne(img: StudioImageDTO) {
    setBusy(t("studio.clean.previewing"));
    try {
      const { blob, report } = await cleanOne(img, s);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { id: img.id, url: URL.createObjectURL(blob), report };
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function zip() {
    if (picked.length === 0) return;
    const files: { name: string; blob: Blob }[] = [];
    for (let i = 0; i < picked.length; i++) {
      setBusy(t("studio.clean.working", { done: i + 1, total: picked.length }));
      try {
        files.push({ name: `${fileBase(picked[i])}.png`, blob: (await cleanOne(picked[i], s)).blob });
      } catch (err) {
        toast.error(`${fileBase(picked[i])}: ${err instanceof Error ? err.message : err}`);
      }
    }
    setBusy(null);
    if (files.length) downloadBlob(await zipBlobs(files), `tasarimlar-${files.length}.zip`);
  }

  /** Secilenleri prompt basina bir SKU olarak (her gorsel bir tasarim, murekkep tonu varyanttan) bolume yukler. */
  async function exportToSection() {
    if (!sectionId || picked.length === 0) return;
    const groups = new Map<string, StudioImageDTO[]>();
    for (const img of picked) groups.set(img.promptId ?? img.id, [...(groups.get(img.promptId ?? img.id) ?? []), img]);
    let skus = 0;
    let g = 0;
    for (const [key, imgs] of groups) {
      g++;
      setBusy(t("studio.clean.exporting", { done: g, total: groups.size }));
      try {
        const blobs: { img: StudioImageDTO; blob: Blob }[] = [];
        for (const img of imgs.slice(0, 30)) blobs.push({ img, blob: (await cleanOne(img, s)).blob });
        const prep = await prepareUploadAction({
          origin: window.location.origin,
          skus: [
            {
              clientKey: key.slice(0, 60),
              sectionId,
              designs: blobs.map(({ img, blob }, i) => ({
                clientKey: `d${i}`,
                inkTone: VARIANT_INK[img.variant as Variant] ?? "any",
                originalName: `${fileBase(img)}.png`,
                files: [{ clientKey: `f${i}`, name: `${fileBase(img)}.png`, role: "front" as const, ext: "png" as const, mimeType: "image/png" as const, size: blob.size }],
              })),
            },
          ],
        });
        if (!prep.ok) throw new Error(prep.error);
        const sku = prep.data!.skus[0];
        if (sku.error || !sku.skuId) throw new Error(sku.error ?? "SKU");
        for (let i = 0; i < sku.designs.length; i++) {
          const f = sku.designs[i].files[0];
          if (!f?.uploadUrl || !f.skuFileId) throw new Error(f?.error ?? "upload");
          const { id } = await putFile(f.uploadUrl, blobs[i].blob, "image/png", () => undefined);
          const done = await completeFileAction({ skuFileId: f.skuFileId, driveFileId: id });
          if (!done.ok) throw new Error(done.error);
        }
        await markExportedAction(
          blobs.map((b) => b.img.id),
          sku.skuId,
        );
        skus++;
      } catch (err) {
        toast.error(`${imgs[0].promptTitle || key}: ${err instanceof Error ? err.message : err}`);
      }
    }
    setBusy(null);
    if (skus > 0) toast.success(t("studio.clean.exportedOk", { count: skus }));
    setSelected(new Set());
    router.refresh();
  }

  async function apiRemove(provider: string) {
    for (let i = 0; i < picked.length; i++) {
      setBusy(t("studio.clean.working", { done: i + 1, total: picked.length }));
      const r = await removeBackgroundApiAction(picked[i].id, provider);
      if (!r.ok) toast.error(r.error);
    }
    setBusy(null);
    router.refresh();
  }

  const num = (k: keyof CleanupSettings, v: string, min: number, max: number) => setS((p) => ({ ...p, [k]: Math.max(min, Math.min(max, Number(v) || 0)) }));

  return (
    <div className="space-y-5">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(list.map((i) => i.id)))}>
              {t("brand.colors.selectAll")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              {t("brand.colors.selectNone")}
            </Button>
            {anySamples &&
              (["all", "templates", "samples"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("rounded-md px-2.5 py-1 text-xs font-medium", kind === k ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}>
                  {t(`studio.clean.kind.${k}`)}
                </button>
              ))}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={showExported} onCheckedChange={(v) => setShowExported(v === true)} /> {t("studio.clean.showExported")}
            </label>
            <span className="ml-auto text-sm text-muted-foreground">{t("studio.prompt.selected", { count: picked.length })}</span>
          </div>
          {list.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("studio.clean.empty")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((img) => (
                <div key={img.id} className="space-y-1">
                  <StudioThumb img={img} checked={selected.has(img.id)} onCheck={(v) => setSelected((prev) => { const n = new Set(prev); if (v) n.add(img.id); else n.delete(img.id); return n; })} />
                  <Button size="xs" variant="ghost" className="w-full" disabled={!!busy} onClick={() => void previewOne(img)}>
                    <Eraser /> {t("studio.clean.preview")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Eraser className="size-4 text-primary" /> {t("studio.clean.settings")}
              </CardTitle>
              <CardDescription>{t("studio.clean.settingsHint")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="cl-tol">{t("studio.clean.tolerance")}</Label>
                  <input id="cl-tol" type="range" min={5} max={120} value={s.tolerance} onChange={(e) => num("tolerance", e.target.value, 5, 120)} className="w-full" />
                  <span className="text-xs tabular-nums text-muted-foreground">{s.tolerance}</span>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cl-fe">{t("studio.clean.feather")}</Label>
                  <input id="cl-fe" type="range" min={1} max={120} value={s.feather} onChange={(e) => num("feather", e.target.value, 1, 120)} className="w-full" />
                  <span className="text-xs tabular-nums text-muted-foreground">{s.feather}</span>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cl-sp">{t("studio.clean.specks")}</Label>
                <input id="cl-sp" type="range" min={0} max={400} step={4} value={s.minSpeckArea} onChange={(e) => num("minSpeckArea", e.target.value, 0, 400)} className="w-full" />
                <span className="text-xs tabular-nums text-muted-foreground">{s.minSpeckArea === 0 ? t("studio.clean.off") : t("studio.clean.speckPx", { px: s.minSpeckArea })}</span>
              </div>
              <label className="flex items-start gap-2">
                <Checkbox checked={s.outerOnly} onCheckedChange={(v) => setS((p) => ({ ...p, outerOnly: v === true }))} className="mt-0.5" />
                <span>
                  {t("studio.clean.outerOnly")}
                  <span className="block text-xs text-muted-foreground">{t("studio.clean.outerOnlyHint")}</span>
                </span>
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={s.trim} onCheckedChange={(v) => setS((p) => ({ ...p, trim: v === true }))} /> {t("studio.clean.trim")}
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={s.skipKey} onCheckedChange={(v) => setS((p) => ({ ...p, skipKey: v === true }))} /> {t("studio.clean.skipKey")}
              </label>
            </CardContent>
          </Card>

          {preview && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{t("studio.clean.previewTitle")}</CardTitle>
                <CardDescription className="text-xs">
                  {t("studio.clean.report", { w: preview.report.width, h: preview.report.height, specks: preview.report.specks })}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2">
                  {["bg-white", "bg-neutral-900"].map((bg) => (
                    <div key={bg} className={cn("aspect-square rounded-lg border", bg)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={preview.url} alt="" className="size-full object-contain" />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("studio.clean.actions")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {busy && (
                <p className="flex items-center gap-2 text-sm">
                  <Loader2 className="size-4 animate-spin" /> {busy}
                </p>
              )}
              <Button className="w-full" variant="outline" disabled={!!busy || picked.length === 0} onClick={() => void zip()}>
                <Download /> {t("studio.clean.zip", { count: picked.length })}
              </Button>
              <div className="space-y-1.5">
                <Label>{t("studio.clean.section")}</Label>
                {sections.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("studio.clean.noSections")}</p>
                ) : (
                  <SingleSelect value={sectionId} onChange={setSectionId} options={sections.map((x) => ({ value: x.id, label: `${x.name} (${x.code})` }))} />
                )}
                <Button className="w-full" disabled={!!busy || picked.length === 0 || !sectionId} onClick={() => void exportToSection()} data-testid="studio-export">
                  <FolderUp /> {t("studio.clean.export", { count: picked.length })}
                </Button>
                <p className="text-xs text-muted-foreground">{t("studio.clean.exportHint")}</p>
              </div>
              <div className="space-y-1.5 border-t pt-3">
                <Label>{t("studio.clean.api")}</Label>
                {providers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("studio.clean.apiNone")}</p>
                ) : (
                  providers.map((p) => (
                    <Button key={p} className="w-full" variant="outline" disabled={!!busy || picked.length === 0} onClick={() => void apiRemove(p)}>
                      <Wand2 /> {t("studio.clean.apiRun", { provider: p === "removebg" ? "remove.bg" : "Photoroom", count: picked.length })}
                    </Button>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
