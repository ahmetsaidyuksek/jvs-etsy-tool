"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronRight, Loader2, RotateCcw, Square, Star, UploadCloud } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/profiles/multi-select";
import {
  blockedReasons,
  countStatuses,
  overallPercent,
  progressLabel,
  runQueue,
  selectQueue,
  type PairOutcome,
  type PairStatus,
  type QueueEntry,
} from "@/lib/mockups/bulk-queue";
import { createDriveReader, type DriveReader } from "@/lib/mockups/drive-read";
import { renderPlan, runUploads, type RenderedImage, type UploadTarget } from "@/lib/mockups/engine";
import {
  EMPTY_MOCKUP_FILTERS,
  clearVisible,
  collectFilterOptions,
  defaultSelectionPrimaryAware,
  hasActiveFilters,
  insertKey,
  selectVisible,
  visibleKeys,
  type FilterOptions,
  type MockupFilters,
} from "@/lib/mockups/selection";
import {
  MAX_RENDERS_PER_PAIR,
  composeListingImages,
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

type Outcome = "ok" | "cancelled" | "error";
type Img = RenderedImage & { url: string };
type PairError = { message: string; noMockups?: boolean };

type PairState = {
  status: PairStatus;
  error: PairError | null;
  plan: RenderPlanDTO | null;
  images: Map<string, Img>;
  order: string[];
  trashPrevious: boolean;
  saveUnselected: boolean;
  notes: string[];
  result: FinalizeRunResult | null;
  upload: { done: number; total: number };
  expanded: boolean;
};

/** Bir cizim turu: sekme degisince/yeniden baslayinca eski turun yazmalari yok sayilir. */
type RenderCtx = { ac: AbortController; stale: boolean };

const EXPANDED_BY_DEFAULT = 3;
const pairKey = (p: RunPair) => `${p.sku.id}|${p.profile.id}`;
const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Bir ciftin mockup kimligi -> plan mockup'i. */
const mockupMapOf = (s: PairState) => new Map((s.plan?.mockups ?? []).map((m) => [m.id, m]));

/** Secim sirasi icin: anahtar -> {ana gorsel mi, mockup sirasi}. */
function selectionInfo(s: PairState): (key: string) => { primary: boolean; rank: number } | undefined {
  const mockups = mockupMapOf(s);
  return (key) => {
    const img = s.images.get(key);
    const m = img ? mockups.get(img.mockupId) : undefined;
    return m ? { primary: m.isPrimary, rank: m.rank } : undefined;
  };
}

/** Filtreye uyan (gorunen) gorsel anahtarlari. */
function visibleOf(s: PairState, filters: MockupFilters): string[] {
  return visibleKeys([...s.images.values()], mockupMapOf(s), filters);
}

function skipText(skipped: readonly SkippedDesign[]): string {
  const parts = skipped.map((s) =>
    s.reason === "no-compatible-mockup"
      ? `Tasarım ${s.designNumber}: mürekkep tonuna uyan boş mockup yok`
      : `Tasarım ${s.designNumber}: mockup kutularına uyan tasarım dosyası yok`,
  );
  return parts.join(" · ");
}

function initialState(index: number): PairState {
  return {
    status: "unrendered",
    error: null,
    plan: null,
    images: new Map(),
    order: [],
    trashPrevious: true,
    saveUnselected: false,
    notes: [],
    result: null,
    upload: { done: 0, total: 0 },
    expanded: index < EXPANDED_BY_DEFAULT,
  };
}

function entryOf(key: string, s: PairState): QueueEntry {
  const fixed = s.plan?.fixedPhotos.length ?? 0;
  return { key, status: s.status, selectedCount: s.order.length, over: listingBudget(fixed, s.order.length).over };
}

// --- Ana bilesen -----------------------------------------------------------------------------------

export function MockupRun({ pairs, onBusyChange }: { pairs: RunPair[]; onBusyChange?: (busy: boolean) => void }) {
  const reader = useMemo<DriveReader>(() => createDriveReader({ getToken: getDriveReadTokenAction }), []);
  const pairByKey = useMemo(() => new Map(pairs.map((p) => [pairKey(p), p])), [pairs]);
  const keys = useMemo(() => pairs.map(pairKey), [pairs]);

  const [states, setStates] = useState<Record<string, PairState>>(() => Object.fromEntries(pairs.map((p, i) => [pairKey(p), initialState(i)])));
  const statesRef = useRef(states);
  const urlsRef = useRef(new Map<string, string[]>());
  const [mode, setModeState] = useState<"idle" | "rendering" | "uploading">("idle");
  const modeRef = useRef<"idle" | "rendering" | "uploading">("idle");
  const [renderProg, setRenderProg] = useState({ pair: 0, pairs: 0, done: 0, total: 0 });
  const [queue, setQueue] = useState<{ keys: string[]; index: number } | null>(null);
  const [summary, setSummary] = useState<{ done: number; failed: number; skipped: number } | null>(null);
  const ctxRef = useRef<RenderCtx | null>(null);
  const stopRef = useRef({ aborted: false });
  // Filtreler bu calismaya ozeldir (kalici degildir); yalnizca secim asamasinda hangi gorsellerin gorunecegini/toplu islemden etkilenecegini belirler.
  const [filters, setFilters] = useState<MockupFilters>(EMPTY_MOCKUP_FILTERS);

  const setMode = useCallback((m: "idle" | "rendering" | "uploading") => {
    modeRef.current = m;
    setModeState(m);
  }, []);

  const patch = useCallback((key: string, p: Partial<PairState> | ((s: PairState) => Partial<PairState>)) => {
    const cur = statesRef.current[key];
    if (!cur) return;
    const upd = typeof p === "function" ? p(cur) : p;
    statesRef.current = { ...statesRef.current, [key]: { ...cur, ...upd } };
    setStates(statesRef.current);
  }, []);

  const releasePair = useCallback(
    (key: string) => {
      for (const u of urlsRef.current.get(key) ?? []) URL.revokeObjectURL(u);
      urlsRef.current.delete(key);
      patch(key, { images: new Map() });
    },
    [patch],
  );

  const busy = mode !== "idle";
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  // Cizim/yukleme sirasinda sekme kapatilirsa uyar.
  useEffect(() => {
    if (!busy) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [busy]);

  // --- Cizim ---

  const renderPair = useCallback(
    async (pair: RunPair, ctx: RenderCtx, onProgress: (done: number, total: number) => void): Promise<Outcome> => {
      const key = pairKey(pair);
      const { sku, profile } = pair;
      const live = () => !ctx.stale;
      const set = (p: Partial<PairState> | ((s: PairState) => Partial<PairState>)) => {
        if (live()) patch(key, p);
      };
      const stop = (message: string, noMockups = false): Outcome => {
        set({ status: "render-failed", error: { message, noMockups } });
        return "error";
      };

      releasePair(key);
      set({ status: "rendering", error: null, result: null, notes: [], plan: null, order: [], upload: { done: 0, total: 0 } });
      try {
        const res = await getRenderPlanAction({ skuId: sku.id, profileId: profile.id });
        if (!live()) return "cancelled";
        if (!res.ok) return stop(res.error);
        const p = res.data;
        set({ plan: p });
        if (p.mockups.length === 0) return stop(p.garmentNotes.length > 0 ? p.garmentNotes.join(" ") : "Bu profilde yüklenmiş boş mockup yok.", true);
        const { jobs, skipped } = planRenders(p.designs, p.mockups, p.profile.colors);
        if (jobs.length === 0) return stop(skipped.length > 0 ? skipText(skipped) : "Uyumlu boş mockup bulunamadı.", true);
        if (jobs.length > MAX_RENDERS_PER_PAIR) return stop(`Çok fazla görsel üretilecek (${jobs.length}); en fazla ${MAX_RENDERS_PER_PAIR}.`);
        if (skipped.length > 0 || p.garmentNotes.length > 0) set({ notes: [...p.garmentNotes, ...(skipped.length > 0 ? [skipText(skipped)] : [])] });

        onProgress(0, jobs.length);
        const outcome = await renderPlan({
          jobs,
          mockups: new Map(p.mockups.map((m) => [m.id, m])),
          fetchBlob: (id, signal) => reader.fetchBlob(id, signal),
          render: renderJobInBrowser,
          signal: ctx.ac.signal,
          concurrency: 2,
          onProgress,
          onImage: (img) => {
            if (!live()) return;
            const url = URL.createObjectURL(img.blob);
            urlsRef.current.set(key, [...(urlsRef.current.get(key) ?? []), url]);
            patch(key, (s) => ({ images: new Map(s.images).set(img.key, { ...img, url }) }));
          },
        });
        if (!live()) return "cancelled";

        const slots = listingBudget(p.fixedPhotos.length, 0).slots;
        const msgs: string[] = [...p.garmentNotes];
        if (skipped.length > 0) msgs.push(skipText(skipped));
        if (outcome.failed.length > 0) msgs.push(`${outcome.failed.length} görsel üretilemedi: ${outcome.failed[0].error}`);
        if (outcome.cancelled) msgs.push(`İptal edildi; ${outcome.images.length} görsel hazır.`);

        if (outcome.images.length === 0) {
          if (outcome.cancelled) {
            set({ status: "unrendered", notes: [] });
            return "cancelled";
          }
          return stop(outcome.failed[0] ? `Hiç görsel üretilemedi: ${outcome.failed[0].error}` : "Hiç görsel üretilemedi.");
        }
        set({ status: "ready", order: defaultSelectionPrimaryAware(outcome.images, new Map(p.mockups.map((m) => [m.id, m])), slots), notes: msgs });
        return outcome.cancelled ? "cancelled" : "ok";
      } catch (err) {
        return stop(errMsg(err, "Üretim başarısız oldu."));
      }
    },
    [patch, reader, releasePair],
  );

  const renderAll = useCallback(
    async (todo: string[]) => {
      if (todo.length === 0 || modeRef.current !== "idle") return;
      const ctx: RenderCtx = { ac: new AbortController(), stale: false };
      ctxRef.current = ctx;
      setMode("rendering");
      setSummary(null);
      setRenderProg({ pair: 0, pairs: todo.length, done: 0, total: 0 });
      try {
        for (const [i, key] of todo.entries()) {
          if (ctx.ac.signal.aborted) break;
          const pair = pairByKey.get(key);
          if (!pair) continue;
          setRenderProg({ pair: i + 1, pairs: todo.length, done: 0, total: 0 });
          const outcome = await renderPair(pair, ctx, (done, total) => setRenderProg({ pair: i + 1, pairs: todo.length, done, total }));
          if (outcome === "cancelled") break;
        }
      } finally {
        if (!ctx.stale) {
          // Iptalde "cizim yapiliyor" kalmis ciftleri bekleyene dondur.
          for (const key of todo) if (statesRef.current[key]?.status === "rendering") patch(key, { status: "unrendered" });
          setMode("idle");
        }
      }
    },
    [pairByKey, patch, renderPair, setMode],
  );

  // Acilista tum ciftleri sirayla ciz. (Strict mode'da ilk tur "stale" olur, ikincisi yeniden baslar.)
  const renderAllRef = useRef(renderAll);
  useEffect(() => {
    renderAllRef.current = renderAll;
  }, [renderAll]);
  useEffect(() => {
    modeRef.current = "idle";
    void renderAllRef.current(keys);
    const urls = urlsRef.current;
    return () => {
      const ctx = ctxRef.current;
      if (ctx) {
        ctx.stale = true;
        ctx.ac.abort();
      }
      for (const list of urls.values()) for (const u of list) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, [keys]);

  // --- Yukleme ---

  const uploadPair = useCallback(
    async (key: string): Promise<PairOutcome> => {
      const pair = pairByKey.get(key);
      const s = statesRef.current[key];
      if (!pair || !s?.plan) return { ok: false, error: "Çizim planı bulunamadı; yeniden çizin." };
      const { sku, profile } = pair;
      const selected = s.order.map((k) => s.images.get(k)).filter((i): i is Img => !!i);
      const extra = s.saveUnselected ? [...s.images.values()].filter((i) => !s.order.includes(i.key)) : [];
      const fail = (message: string): PairOutcome => {
        patch(key, { status: "failed", error: { message } });
        return { ok: false, error: message };
      };
      patch(key, { status: "uploading", error: null, upload: { done: 0, total: 0 }, expanded: true });
      try {
        const prep = await prepareMockupRunAction({
          skuId: sku.id,
          profileId: profile.id,
          origin: window.location.origin,
          trashPrevious: s.trashPrevious,
          items: [
            ...selected.map((i) => ({ designId: i.designId, blankMockupId: i.mockupId, size: i.blob.size, selected: true })),
            ...extra.map((i) => ({ designId: i.designId, blankMockupId: i.mockupId, size: i.blob.size, selected: false })),
          ],
        });
        if (!prep.ok) return fail(prep.error);
        const targets: UploadTarget[] = prep.data.files.map((f) => ({
          rowId: f.rowId,
          key: renderKey(f.designId, f.blankMockupId),
          fileName: f.fileName,
          uploadUrl: f.uploadUrl,
          selected: f.selected,
        }));
        const { failed } = await runUploads({
          targets,
          blobFor: (k) => s.images.get(k)?.blob,
          put: (url, blob) => putFile(url, blob, "image/jpeg", () => undefined),
          complete: async (rowId, driveFileId) => {
            const r = await completeMockupFileAction({ rowId, driveFileId });
            return r.ok ? { ok: true } : r;
          },
          fail: async (rowId) => {
            await failMockupFileAction({ rowId });
          },
          concurrency: 3,
          onProgress: (done, total) => patch(key, { upload: { done, total } }),
        });
        const selectedFailed = failed.filter((f) => f.target.selected);
        if (selectedFailed.length > 0) {
          return fail(`${selectedFailed.length} görsel Drive'a yüklenemedi (${selectedFailed[0].error}). İlan güncellenmedi; tekrar deneyin.`);
        }
        const fin = await finalizeMockupRunAction({ runId: prep.data.runId, trashPrevious: s.trashPrevious });
        if (!fin.ok) return fail(fin.error);
        const result: FinalizeRunResult = {
          ...fin.data,
          warnings: [...fin.data.warnings, ...(failed.length > 0 ? [`${failed.length} seçilmeyen görsel Drive'a kaydedilemedi.`] : [])],
        };
        releasePair(key);
        patch(key, { status: "done", result, order: [], error: null });
        toast.success(`${sku.code} · ${profile.name}: taslak ilan ${fin.data.listingCreated ? "oluşturuldu" : "güncellendi"}`);
        return { ok: true };
      } catch (err) {
        return fail(errMsg(err, "Yükleme başarısız oldu."));
      }
    },
    [pairByKey, patch, releasePair],
  );

  const startQueue = useCallback(
    async (todo: string[]) => {
      if (todo.length === 0 || modeRef.current !== "idle") return;
      stopRef.current = { aborted: false };
      setMode("uploading");
      setSummary(null);
      setQueue({ keys: todo, index: 0 });
      try {
        const res = await runQueue({
          keys: todo,
          signal: stopRef.current,
          run: uploadPair,
          onStart: (_k, i) => setQueue({ keys: todo, index: i }),
        });
        setSummary({ done: res.done.length, failed: res.failed.length, skipped: res.skipped.length });
      } finally {
        setQueue(null);
        setMode("idle");
      }
    },
    [setMode, uploadPair],
  );

  // --- Turetilmis ---

  const entries = useMemo(() => keys.map((k) => entryOf(k, states[k])), [keys, states]);
  const counts = useMemo(() => countStatuses(entries.map((e) => e.status)), [entries]);
  const allQueue = useMemo(() => selectQueue(entries, "all"), [entries]);
  const failedQueue = useMemo(() => selectQueue(entries, "failed"), [entries]);
  const blocked = useMemo(() => blockedReasons(entries), [entries]);
  const toRender = useMemo(() => entries.filter((e) => e.status === "unrendered" || e.status === "render-failed").map((e) => e.key), [entries]);
  const totalMb = useMemo(() => {
    let bytes = 0;
    for (const s of Object.values(states)) for (const i of s.images.values()) bytes += i.blob.size;
    return bytes / (1024 * 1024);
  }, [states]);

  const curKey = queue ? queue.keys[queue.index] : null;
  const curUpload = curKey ? states[curKey]?.upload : null;

  function setSel(key: string, fn: (o: string[]) => string[]) {
    patch(key, (s) => ({ order: fn(s.order) }));
  }

  const filterOptions = useMemo<FilterOptions>(
    () => collectFilterOptions(Object.values(states).flatMap((s) => s.plan?.mockups ?? [])),
    [states],
  );

  /** Toplu secim: yalnizca filtreye uyan gorseller (secili ve duzenlenebilir ciftlerde). */
  function bulk(key: string, mode: "select" | "clear") {
    patch(key, (s) => {
      const visible = visibleOf(s, filters);
      if (mode === "clear") return { order: clearVisible(s.order, visible) };
      const slots = s.plan ? listingBudget(s.plan.fixedPhotos.length, 0).slots : MAX_LISTING_IMAGES;
      return { order: selectVisible(s.order, visible, slots, selectionInfo(s)) };
    });
  }
  const editableKeys = keys.filter((k) => states[k].status === "ready" || states[k].status === "failed");

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Önce tüm SKU × profil çiftleri bu sekmede (tarayıcıda) çizilir; sonra her çift için hangi görsellerin ilana gireceğini seçip tek
        düğmeyle hepsini sırayla Drive&apos;a yükleyebilirsiniz. Çizim ve yükleme bitene kadar sayfayı açık tutun.
      </p>

      {mode === "rendering" && (
        <div className="space-y-2 rounded-xl border p-3">
          <ProgressBar done={renderProg.pair - 1 + (renderProg.total > 0 ? renderProg.done / renderProg.total : 0)} total={renderProg.pairs || 1} />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="tabular-nums text-muted-foreground">
              Çiziliyor: {Math.max(1, renderProg.pair)}/{renderProg.pairs} çift
              {renderProg.total > 0 ? ` · görsel ${renderProg.done}/${renderProg.total}` : " · plan hazırlanıyor…"}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => ctxRef.current?.ac.abort()}>
              <Square /> İptal
            </Button>
          </div>
        </div>
      )}

      {mode === "idle" && toRender.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm">
          <span className="text-muted-foreground">{toRender.length} çift çizilmedi.</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void renderAll(toRender)}>
            <RotateCcw /> Çizilmeyenleri çiz
          </Button>
        </div>
      )}

      <div className="space-y-3 rounded-xl border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="tabular-nums text-muted-foreground">
            {counts.done}/{keys.length} tamam
            {counts.failed + counts["render-failed"] > 0 ? ` · ${counts.failed + counts["render-failed"]} hata` : ""}
            {totalMb > 0 ? ` · bellekte ≈ ${totalMb.toFixed(0)} MB` : ""}
          </span>
        </div>

        {mode === "uploading" && queue && (
          <div className="space-y-1">
            <ProgressBar
              done={overallPercent(queue.index, queue.keys.length, curUpload?.done ?? 0, curUpload?.total ?? 0)}
              total={100}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="tabular-nums text-muted-foreground">
                {progressLabel(queue.index + 1, queue.keys.length, curUpload?.done ?? 0, curUpload?.total ?? 0)}
                {curUpload && curUpload.total === 0 ? " · hazırlanıyor…" : ""}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => {
                  stopRef.current.aborted = true;
                }}>
                <Square /> Mevcut çiftten sonra durdur
              </Button>
            </div>
          </div>
        )}

        {blocked.length > 0 && mode === "idle" && (
          <ul className="space-y-0.5 text-xs text-destructive">
            {blocked.map((b) => {
              const p = pairByKey.get(b.key);
              return (
                <li key={b.key}>
                  {p?.sku.code} × {p?.profile.name}:{" "}
                  {b.reason === "over" ? `Etsy ${MAX_LISTING_IMAGES} görsel sınırı aşılıyor; seçimi azaltın.` : "ilana mockup seçilmedi; bu çift yüklenmeyecek."}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={mode !== "idle" || allQueue.length === 0} onClick={() => void startQueue(allQueue)}>
            {mode === "uploading" ? <Loader2 className="animate-spin" /> : <UploadCloud />}
            Hepsini sırayla Drive&apos;a yükle ve taslaklara ekle ({allQueue.length})
          </Button>
          {failedQueue.length > 0 && (
            <Button type="button" variant="outline" disabled={mode !== "idle"} onClick={() => void startQueue(failedQueue)}>
              <RotateCcw /> Hatalıları tekrar dene ({failedQueue.length})
            </Button>
          )}
        </div>

        {summary && mode === "idle" && (
          <p className="flex items-start gap-2 text-sm" role="status">
            {summary.failed > 0 ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
            )}
            <span>
              Özet: {summary.done} çift tamamlandı
              {summary.failed > 0 ? `, ${summary.failed} çift hata verdi (kartlarda nedenleri var; "Hatalıları tekrar dene" yalnızca bunları yükler)` : ""}
              {summary.skipped > 0 ? `, ${summary.skipped} çift durdurulduğu için atlandı` : ""}.
            </span>
          </p>
        )}
      </div>

      <FilterBar
        options={filterOptions}
        filters={filters}
        onChange={setFilters}
        disabled={mode !== "idle" || editableKeys.length === 0}
        onSelectAll={() => editableKeys.forEach((k) => bulk(k, "select"))}
        onClearAll={() => editableKeys.forEach((k) => bulk(k, "clear"))}
      />

      <div className="space-y-3">
        {pairs.map((p) => {
          const key = pairKey(p);
          const s = states[key];
          return (
            <PairCard
              key={key}
              pair={p}
              state={s}
              filters={filters}
              onBulk={(m) => bulk(key, m)}
              idle={mode === "idle"}
              canUploadOne={mode === "idle" && (s.status === "ready" || s.status === "failed")}
              onToggleOpen={() => patch(key, (x) => ({ expanded: !x.expanded }))}
              onToggleImage={(imgKey) =>
                setSel(key, (o) => {
                  if (o.includes(imgKey)) return o.filter((k) => k !== imgKey);
                  const slots = s.plan ? listingBudget(s.plan.fixedPhotos.length, 0).slots : MAX_LISTING_IMAGES;
                  return o.length >= slots ? o : insertKey(o, imgKey, selectionInfo(s));
                })
              }
              onMove={(idx, dir) => setSel(key, (o) => moveItem(o, idx, dir))}
              onSetOption={(o) => patch(key, o)}
              onUploadOne={() => void startQueue([key])}
              onRerender={() => void renderAll([key])}
            />
          );
        })}
      </div>
    </div>
  );
}

// --- Tek SKU x profil karti ----------------------------------------------------------------------------

const STATUS_LABEL: Record<PairStatus, string> = {
  unrendered: "Çizim bekliyor",
  rendering: "Çiziliyor",
  "render-failed": "Hata",
  ready: "Bekliyor",
  uploading: "Yükleniyor",
  done: "Tamam",
  failed: "Hata",
};

function StatusChip({ status }: { status: PairStatus }) {
  const bad = status === "failed" || status === "render-failed";
  return <Badge variant={bad ? "destructive" : status === "done" ? "default" : "secondary"}>{STATUS_LABEL[status]}</Badge>;
}

function PairCard({
  pair,
  state,
  filters,
  onBulk,
  idle,
  canUploadOne,
  onToggleOpen,
  onToggleImage,
  onMove,
  onSetOption,
  onUploadOne,
  onRerender,
}: {
  pair: RunPair;
  state: PairState;
  filters: MockupFilters;
  onBulk: (mode: "select" | "clear") => void;
  idle: boolean;
  canUploadOne: boolean;
  onToggleOpen: () => void;
  onToggleImage: (key: string) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  onSetOption: (o: Partial<Pick<PairState, "trashPrevious" | "saveUnselected">>) => void;
  onUploadOne: () => void;
  onRerender: () => void;
}) {
  const { sku, profile } = pair;
  const { status, plan, images, order, error, notes, result, upload } = state;
  const editable = idle && (status === "ready" || status === "failed");
  const budget = listingBudget(plan?.fixedPhotos.length ?? 0, order.length);
  const folderPath = plan ? `Etsy Tasarımları / ${plan.sku.sectionName} / ${sku.code} / ${sanitizeName(profile.name, 120) || "Profil"}` : null;
  const orderedList = plan ? composeListingImages(order, plan.fixedPhotos, plan.profile.fixedPhotosPosition) : [];
  const showBody = status === "ready" || status === "uploading" || status === "failed";
  const filtersActive = hasActiveFilters(filters);
  const visible = useMemo(() => new Set(visibleOf(state, filters)), [state, filters]);
  const primaryIds = useMemo(() => new Set((plan?.mockups ?? []).filter((m) => m.isPrimary).map((m) => m.id)), [plan]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <button type="button" onClick={onToggleOpen} aria-expanded={state.expanded} className="min-w-0 text-left">
            <CardTitle className="flex flex-wrap items-center gap-2">
              {state.expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              <span className="font-mono">{sku.code}</span>
              <span className="text-muted-foreground">×</span>
              <span>{profile.name}</span>
            </CardTitle>
            <CardDescription>
              {sku.designCount} tasarım · {profile.mockupCount} boş mockup · {profile.fixedCount} sabit görsel
              {profile.hasVideo ? " · video" : ""}
              {showBody ? ` · ${order.length} seçili` : ""}
            </CardDescription>
          </button>
          <div className="flex items-center gap-2">
            {status === "uploading" && upload.total > 0 && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {upload.done}/{upload.total}
              </span>
            )}
            <StatusChip status={status} />
          </div>
        </div>
      </CardHeader>
      {state.expanded && (
        <CardContent className="space-y-4">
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

          {(status === "render-failed" || status === "unrendered") && (
            <Button type="button" variant="outline" size="sm" disabled={!idle} onClick={onRerender}>
              {status === "render-failed" ? "Tekrar çiz" : "Çiz"}
            </Button>
          )}

          {status === "rendering" && <p className="text-sm text-muted-foreground">Çiziliyor…</p>}

          {notes.length > 0 && (
            <ul className="space-y-1 text-xs text-muted-foreground">
              {notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}

          {plan && showBody && images.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Button type="button" variant="outline" size="xs" disabled={!editable} onClick={() => onBulk("select")} data-testid="select-visible">
                {filtersActive ? "Filtredekileri seç" : "Tümünü seç"}
              </Button>
              <Button type="button" variant="outline" size="xs" disabled={!editable} onClick={() => onBulk("clear")} data-testid="clear-visible">
                {filtersActive ? "Filtredekileri temizle" : "Temizle"}
              </Button>
              {filtersActive && (
                <span data-testid="visible-count">
                  {visible.size}/{images.size} görsel gösteriliyor
                </span>
              )}
            </div>
          )}

          {plan && (status === "rendering" || showBody) && images.size > 0 && (
            <PreviewGrid plan={plan} images={images} order={order} visible={visible} selectable={editable} full={budget.remaining === 0} onToggle={onToggleImage} />
          )}

          {plan && showBody && (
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
                          {img && primaryIds.has(img.mockupId) && (
                            <span className="flex items-center gap-0.5 text-xs text-amber-600 dark:text-amber-400" title="Ana görsel: ilanda ilk sıraya konur">
                              <Star className="size-3.5 fill-current" /> Ana
                            </span>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Yukarı taşı"
                            disabled={!editable || idx === 0}
                            onClick={() => onMove(idx, -1)}
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Aşağı taşı"
                            disabled={!editable || idx === order.length - 1}
                            onClick={() => onMove(idx, 1)}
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
                    checked={state.saveUnselected}
                    disabled={!editable}
                    onCheckedChange={(v) => onSetOption({ saveUnselected: v === true })}
                    aria-label="Seçilmeyenleri de Drive'a kaydet"
                  />
                  Seçilmeyenleri de Drive&apos;a kaydet
                </label>
                {plan.previousCount > 0 && (
                  <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                    <Checkbox
                      checked={state.trashPrevious}
                      disabled={!editable}
                      onCheckedChange={(v) => onSetOption({ trashPrevious: v === true })}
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

              {status === "uploading" && (
                <div className="space-y-1">
                  <ProgressBar done={upload.done} total={upload.total || 1} />
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {upload.total === 0 ? "Yükleme hazırlanıyor…" : `Drive'a yükleniyor: ${upload.done}/${upload.total}`}
                  </p>
                </div>
              )}
              <Button type="button" variant="outline" size="sm" disabled={!canUploadOne || order.length === 0 || budget.over} onClick={onUploadOne}>
                {status === "uploading" ? <Loader2 className="animate-spin" /> : <UploadCloud />}
                Yalnız bunu yükle
              </Button>
            </div>
          )}

          {status === "done" && result && (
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
                <Link href="/listings?view=table&sync=unsynced" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Toplu Düzenle&apos;de aç
                </Link>
                <Button type="button" variant="outline" size="sm" disabled={!idle} onClick={onRerender}>
                  Yeniden üret
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// --- Parcalar ---------------------------------------------------------------------------------------

function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((done / Math.max(1, total)) * 100)));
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
  visible,
  selectable,
  full,
  onToggle,
}: {
  plan: RenderPlanDTO;
  images: ReadonlyMap<string, Img>;
  order: readonly string[];
  /** Filtreye uyan (gosterilen) gorsel anahtarlari */
  visible: ReadonlySet<string>;
  selectable: boolean;
  full: boolean;
  onToggle: (key: string) => void;
}) {
  const primaryIds = new Set(plan.mockups.filter((m) => m.isPrimary).map((m) => m.id));
  return (
    <div className="space-y-5">
      {plan.designs.map((d) => {
        const list = [...images.values()].filter((i) => i.designId === d.id && visible.has(i.key));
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
                    {primaryIds.has(img.mockupId) && (
                      <span className="absolute bottom-12 left-2 flex items-center gap-0.5 rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-amber-600 shadow-sm dark:text-amber-400">
                        <Star className="size-3 fill-current" /> Ana görsel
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

// --- Filtre cubugu --------------------------------------------------------------------------------------

function FilterBar({
  options,
  filters,
  onChange,
  disabled,
  onSelectAll,
  onClearAll,
}: {
  options: FilterOptions;
  filters: MockupFilters;
  onChange: (f: MockupFilters) => void;
  disabled: boolean;
  onSelectAll: () => void;
  onClearAll: () => void;
}) {
  const dims: { key: keyof MockupFilters; label: string }[] = [
    { key: "garmentTypes", label: "Tişört türü" },
    { key: "genders", label: "Cinsiyet" },
    { key: "views", label: "Görünüm" },
    { key: "placements", label: "Tasarım yeri" },
  ];
  const shown = dims.filter((d) => options[d.key].length > 0);
  if (shown.length === 0) return null;
  const active = hasActiveFilters(filters);
  return (
    <div className="space-y-2 rounded-xl border p-3" data-testid="mockup-filters">
      <div className="flex flex-wrap items-end gap-3">
        {shown.map((d) => (
          <div key={d.key} className="space-y-1">
            <Label htmlFor={`mf-${d.key}`} className="text-xs">
              {d.label}
            </Label>
            <MultiSelect
              id={`mf-${d.key}`}
              className="w-44"
              value={filters[d.key]}
              onChange={(next) => onChange({ ...filters, [d.key]: next })}
              options={options[d.key]}
              placeholder="Hepsi"
            />
          </div>
        ))}
        {active && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(EMPTY_MOCKUP_FILTERS)}>
            Filtreleri temizle
          </Button>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onSelectAll}>
            {active ? "Filtredekileri tüm çiftlerde seç" : "Tümünü seç"}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onClearAll}>
            {active ? "Filtredekileri tüm çiftlerde temizle" : "Tümünü temizle"}
          </Button>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Filtreler yalnızca gösterilen önizlemeleri ve &quot;Tümünü seç / temizle&quot; düğmelerini etkiler; gizli görsellerin mevcut seçimi korunur. Filtre bu çalışmaya özeldir.
      </p>
    </div>
  );
}
