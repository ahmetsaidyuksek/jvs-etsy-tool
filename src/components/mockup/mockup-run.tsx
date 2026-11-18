"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Loader2, Play, Square, UploadCloud } from "lucide-react";
import {
  completeMockupFileAction,
  failMockupFileAction,
  finalizeMockupRunAction,
  getRenderPlanAction,
  prepareMockupRunAction,
} from "@/app/(dashboard)/mockup/actions";
import { getDriveReadTokenAction } from "@/app/(dashboard)/drive-actions";
import type { MockupProfile } from "@/components/mockup/mockup-flow";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { createDriveReader, type DriveReader } from "@/lib/mockups/drive-read";
import { renderPlan, runUploads, type RenderedImage, type UploadTarget } from "@/lib/mockups/engine";
import {
  MAX_RENDERS_PER_PAIR,
  composeListingImages,
  defaultSelection,
  listingBudget,
  moveItem,
  planRenders,
  renderKey,
  type SkippedDesign,
} from "@/lib/mockups/plan";
import { renderJobInBrowser } from "@/lib/mockups/render";
import type { FinalizeRunResult, RenderPlanDTO } from "@/lib/mockups/types";
import { mediaThumbUrl } from "@/lib/profile-media/client";
import { MAX_LISTING_IMAGES, sanitizeName } from "@/lib/profile-media/types";
import type { SkuCardDTO } from "@/lib/sections/types";
import { putFile } from "@/lib/uploads/browser";
import { INK_TONE_LABELS } from "@/lib/uploads/naming";
import { cn } from "cn";

export type RunPair = { sku: SkuCardDTO; profile: MockupProfile };

type Phase = "idle" | "planning" | "rendering" | "ready" | "uploading" | "done" | "error";
type Outcome = "ok" | "cancelled" | "error";
type PanelApi = { start: () => Promise<Outcome>; canStart: () => boolean };
type Img = RenderedImage & { url: string };

const pairKey = (p: RunPair) => `${p.sku.id}|${p.profile.id}`;

function skipText(skipped: readonly SkippedDesign[]): string {
  const parts = skipped.map((s) =>
    s.reason === "no-compatible-mockup"
      ? `Tasarım ${s.designNumber}: mürekkep tonuna uyan boş mockup yok`
      : `Tasarım ${s.designNumber}: mockup kutularına uyan tasarım dosyası yok`,
  );
  return parts.join(" · ");
}

// --- Liste -----------------------------------------------------------------------------------------

export function MockupRun({ pairs, onBusyChange }: { pairs: RunPair[]; onBusyChange?: (busy: boolean) => void }) {
  const reader = useMemo<DriveReader>(() => createDriveReader({ getToken: getDriveReadTokenAction }), []);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const apis = useRef(new Map<string, PanelApi>());

  const register = useCallback((key: string, api: PanelApi | null) => {
    if (api) apis.current.set(key, api);
    else apis.current.delete(key);
  }, []);

  const busy = activeKey !== null || runningAll;
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  // Uretim/yukleme sirasinda sekme kapatilirsa uyar.
  useEffect(() => {
    if (!activeKey) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [activeKey]);

  async function runAll() {
    setRunningAll(true);
    try {
      for (const p of pairs) {
        const api = apis.current.get(pairKey(p));
        if (!api || !api.canStart()) continue;
        const outcome = await api.start();
        if (outcome === "cancelled") break;
      }
    } finally {
      setRunningAll(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Görseller bu sekmede (tarayıcıda) üretilir; üretim ve yükleme bitene kadar sayfayı açık tutun. Her SKU × profil için
          önizleyip hangi görsellerin ilana gireceğini siz seçersiniz.
        </p>
        {pairs.length > 1 && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={runAll}>
            <Play /> Tümünü sırayla üret ({pairs.length})
          </Button>
        )}
      </div>
      {pairs.map((p) => (
        <PairPanel
          key={pairKey(p)}
          pair={p}
          reader={reader}
          activeKey={activeKey}
          lockedByQueue={runningAll}
          onBusy={setActiveKey}
          register={register}
        />
      ))}
    </div>
  );
}

// --- Tek SKU x profil paneli -------------------------------------------------------------------------

function PairPanel({
  pair,
  reader,
  activeKey,
  lockedByQueue,
  onBusy,
  register,
}: {
  pair: RunPair;
  reader: DriveReader;
  activeKey: string | null;
  lockedByQueue: boolean;
  onBusy: (key: string | null) => void;
  register: (key: string, api: PanelApi | null) => void;
}) {
  const { sku, profile } = pair;
  const key = pairKey(pair);

  const [phase, setPhaseState] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  const [error, setError] = useState<{ message: string; noMockups?: boolean } | null>(null);
  const [plan, setPlan] = useState<RenderPlanDTO | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [images, setImages] = useState<Map<string, Img>>(new Map());
  const [order, setOrder] = useState<string[]>([]);
  const [trashPrevious, setTrashPrevious] = useState(true);
  const [saveUnselected, setSaveUnselected] = useState(false);
  const [upload, setUpload] = useState({ done: 0, total: 0 });
  const [notes, setNotes] = useState<string[]>([]);
  const [result, setResult] = useState<FinalizeRunResult | null>(null);

  const blobsRef = useRef(new Map<string, RenderedImage>());
  const urlsRef = useRef(new Set<string>());
  const abortRef = useRef<AbortController | null>(null);

  const go = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const releaseImages = useCallback(() => {
    for (const u of urlsRef.current) URL.revokeObjectURL(u);
    urlsRef.current.clear();
    blobsRef.current.clear();
    setImages(new Map());
  }, []);

  const start = useCallback(async (): Promise<Outcome> => {
    const ac = new AbortController();
    abortRef.current = ac;
    releaseImages();
    setError(null);
    setResult(null);
    setNotes([]);
    setPlan(null);
    setOrder([]);
    setProgress({ done: 0, total: 0 });
    onBusy(key);
    go("planning");

    const stop = (message: string, noMockups = false): Outcome => {
      setError({ message, noMockups });
      go("error");
      return "error";
    };

    try {
      const res = await getRenderPlanAction({ skuId: sku.id, profileId: profile.id });
      if (!res.ok) return stop(res.error);
      const p = res.data;
      setPlan(p);
      if (p.mockups.length === 0) return stop("Bu profilde yüklenmiş boş mockup yok.", true);
      const { jobs, skipped } = planRenders(p.designs, p.mockups, p.profile.colors);
      if (jobs.length === 0) return stop(skipped.length > 0 ? skipText(skipped) : "Uyumlu boş mockup bulunamadı.", true);
      if (jobs.length > MAX_RENDERS_PER_PAIR) return stop(`Çok fazla görsel üretilecek (${jobs.length}); en fazla ${MAX_RENDERS_PER_PAIR}.`);
      if (skipped.length > 0) setNotes([skipText(skipped)]);

      go("rendering");
      setProgress({ done: 0, total: jobs.length });
      const outcome = await renderPlan({
        jobs,
        mockups: new Map(p.mockups.map((m) => [m.id, m])),
        fetchBlob: (id, signal) => reader.fetchBlob(id, signal),
        render: renderJobInBrowser,
        signal: ac.signal,
        concurrency: 2,
        onProgress: (done, total) => setProgress({ done, total }),
        onImage: (img) => {
          const url = URL.createObjectURL(img.blob);
          urlsRef.current.add(url);
          blobsRef.current.set(img.key, img);
          setImages((prev) => new Map(prev).set(img.key, { ...img, url }));
        },
      });

      const slots = listingBudget(p.fixedPhotos.length, 0).slots;
      setOrder(defaultSelection(outcome.images, slots));
      const msgs: string[] = [];
      if (skipped.length > 0) msgs.push(skipText(skipped));
      if (outcome.failed.length > 0) msgs.push(`${outcome.failed.length} görsel üretilemedi: ${outcome.failed[0].error}`);
      if (outcome.cancelled) msgs.push(`İptal edildi; ${outcome.images.length} görsel hazır.`);
      setNotes(msgs);

      if (outcome.images.length === 0) {
        setNotes([]);
        if (outcome.cancelled) {
          go("idle");
          return "cancelled";
        }
        return stop(outcome.failed[0] ? `Hiç görsel üretilemedi: ${outcome.failed[0].error}` : "Hiç görsel üretilemedi.");
      }
      go("ready");
      return outcome.cancelled ? "cancelled" : "ok";
    } catch (err) {
      return stop(err instanceof Error && err.message ? err.message : "Üretim başarısız oldu.");
    } finally {
      onBusy(null);
    }
  }, [sku.id, profile.id, reader, key, onBusy, go, releaseImages]);

  useEffect(() => {
    register(key, { start, canStart: () => phaseRef.current === "idle" });
    return () => register(key, null);
  }, [key, start, register]);

  useEffect(() => {
    const urls = urlsRef.current;
    const ac = abortRef;
    return () => {
      ac.current?.abort();
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, []);

  function cancel() {
    abortRef.current?.abort();
  }

  function toggle(imgKey: string) {
    setOrder((prev) => {
      if (prev.includes(imgKey)) return prev.filter((k) => k !== imgKey);
      const slots = plan ? listingBudget(plan.fixedPhotos.length, 0).slots : MAX_LISTING_IMAGES;
      return prev.length >= slots ? prev : [...prev, imgKey];
    });
  }

  async function doUpload() {
    if (!plan || phaseRef.current !== "ready") return;
    const selected = order.map((k) => blobsRef.current.get(k)).filter((i): i is RenderedImage => !!i);
    const extra = saveUnselected ? [...blobsRef.current.values()].filter((i) => !order.includes(i.key)) : [];
    onBusy(key);
    go("uploading");
    setError(null);
    setUpload({ done: 0, total: 0 });
    try {
      const prep = await prepareMockupRunAction({
        skuId: sku.id,
        profileId: profile.id,
        origin: window.location.origin,
        trashPrevious,
        items: [
          ...selected.map((i) => ({ designId: i.designId, blankMockupId: i.mockupId, size: i.blob.size, selected: true })),
          ...extra.map((i) => ({ designId: i.designId, blankMockupId: i.mockupId, size: i.blob.size, selected: false })),
        ],
      });
      if (!prep.ok) {
        setError({ message: prep.error });
        go("ready");
        return;
      }
      const targets: UploadTarget[] = prep.data.files.map((f) => ({
        rowId: f.rowId,
        key: renderKey(f.designId, f.blankMockupId),
        fileName: f.fileName,
        uploadUrl: f.uploadUrl,
        selected: f.selected,
      }));
      const { failed } = await runUploads({
        targets,
        blobFor: (k) => blobsRef.current.get(k)?.blob,
        put: (url, blob) => putFile(url, blob, "image/jpeg", () => undefined),
        complete: async (rowId, driveFileId) => {
          const r = await completeMockupFileAction({ rowId, driveFileId });
          return r.ok ? { ok: true } : r;
        },
        fail: async (rowId) => {
          await failMockupFileAction({ rowId });
        },
        concurrency: 3,
        onProgress: (done, total) => setUpload({ done, total }),
      });
      const selectedFailed = failed.filter((f) => f.target.selected);
      if (selectedFailed.length > 0) {
        setError({ message: `${selectedFailed.length} görsel Drive'a yüklenemedi (${selectedFailed[0].error}). İlan güncellenmedi; tekrar deneyin.` });
        go("ready");
        return;
      }
      const fin = await finalizeMockupRunAction({ runId: prep.data.runId, trashPrevious });
      if (!fin.ok) {
        setError({ message: fin.error });
        go("ready");
        return;
      }
      setResult({
        ...fin.data,
        warnings: [...fin.data.warnings, ...(failed.length > 0 ? [`${failed.length} seçilmeyen görsel Drive'a kaydedilemedi.`] : [])],
      });
      releaseImages();
      setOrder([]);
      go("done");
      toast.success(`${sku.code} · ${profile.name}: taslak ilan ${fin.data.listingCreated ? "oluşturuldu" : "güncellendi"}`);
    } catch (err) {
      setError({ message: err instanceof Error && err.message ? err.message : "Yükleme başarısız oldu." });
      go("ready");
    } finally {
      onBusy(null);
    }
  }

  const busyElsewhere = (activeKey !== null && activeKey !== key) || lockedByQueue;
  const budget = listingBudget(plan?.fixedPhotos.length ?? 0, order.length);
  const folderPath = plan ? `Etsy Tasarımları / ${plan.sku.sectionName} / ${sku.code} / ${sanitizeName(profile.name, 120) || "Profil"}` : null;
  const orderedList = plan ? composeListingImages(order, plan.fixedPhotos, plan.profile.fixedPhotosPosition) : [];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{sku.code}</span>
              <span className="text-muted-foreground">×</span>
              <span>{profile.name}</span>
            </CardTitle>
            <CardDescription>
              {sku.designCount} tasarım · {profile.mockupCount} boş mockup · {profile.fixedCount} sabit görsel
              {profile.hasVideo ? " · video" : ""}
            </CardDescription>
          </div>
          <PhaseBadge phase={phase} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {phase === "idle" && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={busyElsewhere} onClick={() => void start()}>
              <Play /> Mockup üret
            </Button>
            {profile.mockupCount === 0 && (
              <p className="text-sm text-destructive">
                Bu profilde boş mockup yok.{" "}
                <Link href={`/profiles/${profile.id}`} className="underline underline-offset-4">
                  Profile git
                </Link>
              </p>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="space-y-2">
              <p>{error.message}</p>
              {error.noMockups && (
                <Link href={`/profiles/${profile.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Profilin mockup&apos;larına git
                </Link>
              )}
            </div>
          </div>
        )}

        {phase === "error" && (
          <Button type="button" variant="outline" disabled={busyElsewhere} onClick={() => void start()}>
            Tekrar dene
          </Button>
        )}

        {(phase === "planning" || phase === "rendering") && (
          <div className="space-y-2">
            <ProgressBar done={progress.done} total={progress.total || 1} />
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground tabular-nums">
                {phase === "planning" ? "Plan hazırlanıyor…" : `Üretiliyor: ${progress.done}/${progress.total} görsel`}
              </span>
              {phase === "rendering" && (
                <Button type="button" variant="outline" size="sm" onClick={cancel}>
                  <Square /> İptal
                </Button>
              )}
            </div>
          </div>
        )}

        {notes.length > 0 && (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}

        {plan && (phase === "rendering" || phase === "ready" || phase === "uploading") && images.size > 0 && (
          <PreviewGrid
            plan={plan}
            images={images}
            order={order}
            selectable={phase === "ready"}
            full={budget.remaining === 0}
            onToggle={toggle}
          />
        )}

        {plan && (phase === "ready" || phase === "uploading") && (
          <div className="space-y-4 rounded-xl border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium">İlandaki sıra</h3>
              <span
                className={cn("text-sm font-semibold tabular-nums", budget.over ? "text-destructive" : "text-foreground")}
                aria-label="Seçilen görsel sayısı"
              >
                {budget.total}/{budget.limit}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {order.length} mockup + {budget.fixed} sabit fotoğraf
              {plan.video ? " · video ilana ayrıca eklenir" : ""}. Sabit fotoğraflar mockup&apos;lardan{" "}
              {plan.profile.fixedPhotosPosition === "before" ? "önce" : "sonra"} gelir.
            </p>
            {orderedList.length === 0 ? (
              <p className="text-sm text-muted-foreground">Henüz görsel seçilmedi.</p>
            ) : (
              <ol className="space-y-1.5">
                {(() => {
                  let mi = -1;
                  return orderedList.map((entry, i) => {
                    if (entry.kind === "fixed") {
                      return (
                        <li key={`f-${entry.item.id}`} className="flex items-center gap-3 rounded-lg bg-muted/40 p-1.5 text-sm">
                          <span className="w-6 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={mediaThumbUrl(entry.item.id, 100)} alt="" className="size-10 rounded-md bg-muted object-cover" />
                          <span className="min-w-0 flex-1 truncate">Sabit fotoğraf · {entry.item.fileName}</span>
                        </li>
                      );
                    }
                    mi++;
                    const idx = mi;
                    const img = images.get(entry.item);
                    return (
                      <li key={`m-${entry.item}`} className="flex items-center gap-3 rounded-lg border p-1.5 text-sm">
                        <span className="w-6 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {img && <img src={img.url} alt="" className="size-10 rounded-md bg-muted object-cover" />}
                        <span className="min-w-0 flex-1 truncate">
                          {img ? `Tasarım ${img.designNumber} · ${img.colorValue} · ${img.viewLabel}` : entry.item}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Yukarı taşı"
                          disabled={phase !== "ready" || idx === 0}
                          onClick={() => setOrder((o) => moveItem(o, idx, -1))}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Aşağı taşı"
                          disabled={phase !== "ready" || idx === order.length - 1}
                          onClick={() => setOrder((o) => moveItem(o, idx, 1))}
                        >
                          <ArrowDown />
                        </Button>
                      </li>
                    );
                  });
                })()}
              </ol>
            )}
            {plan.video && <p className="text-xs text-muted-foreground">Video: {plan.video.fileName}</p>}
            {budget.over && (
              <p className="text-xs text-destructive">
                Etsy ilan başına en fazla {budget.limit} görsel kabul eder; bazı mockup&apos;ların işaretini kaldırın.
              </p>
            )}

            <div className="space-y-2 border-t pt-3">
              {folderPath && <p className="text-xs text-muted-foreground">Drive klasörü: {folderPath}</p>}
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={saveUnselected}
                  disabled={phase !== "ready"}
                  onCheckedChange={(v) => setSaveUnselected(v === true)}
                  aria-label="Seçilmeyenleri de Drive'a kaydet"
                />
                Seçilmeyenleri de Drive&apos;a kaydet
              </label>
              {plan.previousCount > 0 && (
                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={trashPrevious}
                    disabled={phase !== "ready"}
                    onCheckedChange={(v) => setTrashPrevious(v === true)}
                    aria-label="Önceki mockup'ları çöpe taşı"
                  />
                  Önceki mockup&apos;ları çöpe taşı ({plan.previousCount} dosya)
                </label>
              )}
              {plan.listing && (
                <p className="text-xs text-muted-foreground">
                  Bu SKU × profil için taslak ilan zaten var; görselleri ve videosu güncellenecek (diğer alanlar korunur).
                </p>
              )}
            </div>

            {phase === "uploading" && (
              <div className="space-y-1">
                <ProgressBar done={upload.done} total={upload.total || 1} />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {upload.total === 0 ? "Yükleme hazırlanıyor…" : `Drive'a yükleniyor: ${upload.done}/${upload.total}`}
                </p>
              </div>
            )}
            <Button
              type="button"
              disabled={phase !== "ready" || order.length === 0 || budget.over || busyElsewhere}
              onClick={() => void doUpload()}
            >
              {phase === "uploading" ? <Loader2 className="animate-spin" /> : <UploadCloud />}
              Drive&apos;a yükle ve taslağı oluştur
            </Button>
          </div>
        )}

        {phase === "done" && result && (
          <div className="space-y-3 rounded-xl border border-primary/40 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4 text-primary" />
              Taslak ilan {result.listingCreated ? "oluşturuldu" : "güncellendi"}: {result.imageCount} görsel
              {result.hasVideo ? " + video" : ""}.
            </p>
            {result.trashed > 0 && <p className="text-muted-foreground">{result.trashed} önceki mockup Drive çöpüne taşındı.</p>}
            {result.warnings.length > 0 && (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Link href={`/listings/${result.listingId}`} className={buttonVariants({ size: "sm" })}>
                İlanı aç
              </Link>
              <Link href="/bulk?filter=unsynced" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Toplu Düzenle&apos;de aç
              </Link>
              <Button type="button" variant="outline" size="sm" disabled={busyElsewhere} onClick={() => void start()}>
                Yeniden üret
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// --- Parcalar ---------------------------------------------------------------------------------------

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Bekliyor",
  planning: "Hazırlanıyor",
  rendering: "Üretiliyor",
  ready: "Önizleme hazır",
  uploading: "Yükleniyor",
  done: "Tamamlandı",
  error: "Hata",
};

function PhaseBadge({ phase }: { phase: Phase }) {
  return <Badge variant={phase === "error" ? "destructive" : phase === "done" ? "default" : "secondary"}>{PHASE_LABEL[phase]}</Badge>;
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}

function PreviewGrid({
  plan,
  images,
  order,
  selectable,
  full,
  onToggle,
}: {
  plan: RenderPlanDTO;
  images: ReadonlyMap<string, Img>;
  order: readonly string[];
  selectable: boolean;
  full: boolean;
  onToggle: (key: string) => void;
}) {
  return (
    <div className="space-y-5">
      {plan.designs.map((d) => {
        const list = [...images.values()].filter((i) => i.designId === d.id);
        if (list.length === 0) return null;
        return (
          <section key={d.id} className="space-y-2">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
              Tasarım {d.number}
              <span className="text-xs font-normal text-muted-foreground">{INK_TONE_LABELS[d.inkTone]}</span>
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {list.map((img) => {
                const pos = order.indexOf(img.key);
                const checked = pos >= 0;
                const disabled = !selectable || (!checked && full);
                return (
                  <label
                    key={img.key}
                    className={cn(
                      "group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card transition-colors",
                      checked && "border-primary ring-1 ring-primary",
                      disabled && !checked && "opacity-70",
                      !selectable && "cursor-default",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt={`Tasarım ${img.designNumber} · ${img.colorValue} · ${img.viewLabel}`} className="aspect-[4/5] w-full bg-muted object-contain" />
                    <span className="absolute left-2 top-2 rounded-md bg-background/90 p-1 shadow-sm">
                      <Checkbox
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={() => onToggle(img.key)}
                        aria-label={`Tasarım ${img.designNumber} ${img.colorValue} ${img.viewLabel} ilana ekle`}
                      />
                    </span>
                    {checked && (
                      <span className="absolute right-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">
                        {pos + 1}
                      </span>
                    )}
                    <span className="space-y-0.5 p-2 text-xs">
                      <span className="block font-medium">Tasarım {img.designNumber}</span>
                      <span className="block truncate text-muted-foreground">
                        {img.colorValue} · {img.viewLabel}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
