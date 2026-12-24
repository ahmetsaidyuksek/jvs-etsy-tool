"use client";

import { storageKeyForView } from "@/lib/browser-scope";
import { usePendingFeedback } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronRight, Loader2, RotateCcw, SlidersHorizontal, Square, Star, UploadCloud } from "lucide-react";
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
import { useT } from "@/lib/i18n/client";
import { useValueLabel } from "@/lib/mockups/use-value-label";
import type { TFunction } from "@/lib/i18n/translate";
import type { TranslationKey } from "@/lib/i18n/types";
import {
  blockedReasons,
  countStatuses,
  chunkKeys,
  overallPercent,
  runQueue,
  selectQueue,
  type PairOutcome,
  type PairStatus,
  type QueueEntry,
} from "@/lib/mockups/bulk-queue";
import { createDriveReader, type DriveReader } from "@/lib/mockups/drive-read";
import { readRunCheckpoint, runFingerprint, type RunCheckpoint } from "@/lib/mockups/run-resume";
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
import { cn } from "cn";

export type RunPair = { sku: SkuCardDTO; profile: MockupProfile };

/** Ust bilesene bildirilen calisma sonucu: tamamlanan taslak ilanlar ve sayilar. */
export type RunResults = { listingIds: string[]; total: number; done: number; failed: number; busy: boolean };

/** Otomatik kipte bir turda cizilip yuklenen cift sayisi (bellek sinirli kalir). */
const AUTO_CHUNK = 3;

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

function skipText(t: TFunction, skipped: readonly SkippedDesign[]): string {
  const parts = skipped.map((s) =>
    s.reason === "no-compatible-mockup"
      ? t("mockupRun.skipNoBlank", { n: s.designNumber })
      : t("mockupRun.skipNoBoxes", { n: s.designNumber }),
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

export function MockupRun({
  targetShopId,
  pairs,
  auto = false,
  onBusyChange,
  onResults,
}: {
  targetShopId: string;
  pairs: RunPair[];
  /** true: cizer, otomatik secer, Drive'a yukler ve taslak ilanlari olusturur (ayrintili secim istege bagli acilir) */
  auto?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onResults?: (r: RunResults) => void;
}) {
  const t = useT();
  const reader = useMemo<DriveReader>(() => createDriveReader({ getToken: getDriveReadTokenAction }), []);
  const pairByKey = useMemo(() => new Map(pairs.map((p) => [pairKey(p), p])), [pairs]);
  const keys = useMemo(() => pairs.map(pairKey), [pairs]);

  const [states, setStates] = useState<Record<string, PairState>>(() => Object.fromEntries(pairs.map((p, i) => [pairKey(p), initialState(i)])));
  const statesRef = useRef(states);
  const urlsRef = useRef(new Map<string, string[]>());
  const [mode, setModeState] = useState<"idle" | "rendering" | "uploading">("idle");
  usePendingFeedback(mode !== "idle");
  const modeRef = useRef<"idle" | "rendering" | "uploading">("idle");
  const [renderProg, setRenderProg] = useState({ pair: 0, pairs: 0, done: 0, total: 0 });
  const [queue, setQueue] = useState<{ keys: string[]; index: number } | null>(null);
  const [summary, setSummary] = useState<{ done: number; failed: number; skipped: number } | null>(null);
  const ctxRef = useRef<RenderCtx | null>(null);
  const stopRef = useRef({ aborted: false });
  const retryCheckpoints = useRef(new Map<string, RunCheckpoint>());
  // Filtreler bu calismaya ozeldir (kalici degildir); yalnizca secim asamasinda hangi gorsellerin gorunecegini/toplu islemden etkilenecegini belirler.
  const [filters, setFilters] = useState<MockupFilters>(EMPTY_MOCKUP_FILTERS);
  // Otomatik kipte ayrintili secim (tum izgara) baslangicta kapali
  const [showGrid, setShowGrid] = useState(!auto);
  const autoRef = useRef(auto);
  const autoToken = useRef(0);
  const autoStop = useRef(false);
  const onResultsRef = useRef(onResults);
  useEffect(() => {
    onResultsRef.current = onResults;
  }, [onResults]);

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
        if (p.mockups.length === 0) return stop(p.garmentNotes.length > 0 ? p.garmentNotes.join(" ") : t("mockupRun.noBlankInProfile"), true);
        const { jobs, skipped } = planRenders(p.designs, p.mockups, p.profile.colors);
        if (jobs.length === 0) return stop(skipped.length > 0 ? skipText(t, skipped) : t("mockupRun.noCompatibleBlank"), true);
        if (jobs.length > MAX_RENDERS_PER_PAIR) return stop(t("mockupRun.tooManyImages", { count: jobs.length, max: MAX_RENDERS_PER_PAIR }));
        if (skipped.length > 0 || p.garmentNotes.length > 0) set({ notes: [...p.garmentNotes, ...(skipped.length > 0 ? [skipText(t, skipped)] : [])] });

        onProgress(0, jobs.length);
        const outcome = await renderPlan({
          jobs,
          mockups: new Map(p.mockups.map((m) => [m.id, m])),
          fetchBlob: (id, signal) => reader.fetchBlob(id, signal),
          render: (a) => renderJobInBrowser({ ...a, badges: p.badges }),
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
        if (skipped.length > 0) msgs.push(skipText(t, skipped));
        if (outcome.failed.length > 0) msgs.push(t("mockupRun.imagesFailed", { count: outcome.failed.length, error: outcome.failed[0].error }));
        if (outcome.cancelled) msgs.push(t("mockupRun.cancelledReady", { count: outcome.images.length }));

        if (outcome.images.length === 0) {
          if (outcome.cancelled) {
            set({ status: "unrendered", notes: [] });
            return "cancelled";
          }
          return stop(outcome.failed[0] ? t("mockupRun.noImagesError", { error: outcome.failed[0].error }) : t("mockupRun.noImages"));
        }
        set({ status: "ready", order: defaultSelectionPrimaryAware(outcome.images, new Map(p.mockups.map((m) => [m.id, m])), slots), notes: msgs });
        return outcome.cancelled ? "cancelled" : "ok";
      } catch (err) {
        return stop(errMsg(err, t("mockupRun.renderFailed")));
      }
    },
    [patch, reader, releasePair, t],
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
  const runAutoRef = useRef<(todo: string[], token: number) => Promise<void>>(async () => undefined);
  /** Calisan otomatik tur varsa gecersiz kilar (kapanista / yeniden baslayista). */
  const invalidateAuto = useCallback(() => {
    autoToken.current++;
  }, []);
  useEffect(() => {
    modeRef.current = "idle";
    autoToken.current++;
    if (!autoRef.current) void renderAllRef.current(keys);
    const urls = urlsRef.current;
    return () => {
      invalidateAuto();
      const ctx = ctxRef.current;
      if (ctx) {
        ctx.stale = true;
        ctx.ac.abort();
      }
      for (const list of urls.values()) for (const u of list) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, [keys, invalidateAuto]);

  // --- Yukleme ---

  const uploadPair = useCallback(
    async (key: string): Promise<PairOutcome> => {
      const pair = pairByKey.get(key);
      const s = statesRef.current[key];
      if (!pair || !s?.plan) return { ok: false, error: t("mockupRun.planNotFound") };
      const { sku, profile } = pair;
      const selected = s.order.map((k) => s.images.get(k)).filter((i): i is Img => !!i);
      const extra = s.saveUnselected ? [...s.images.values()].filter((i) => !s.order.includes(i.key)).sort((a, b) => a.key.localeCompare(b.key)) : [];
      const fail = (message: string): PairOutcome => {
        patch(key, { status: "failed", error: { message } });
        return { ok: false, error: message };
      };
      patch(key, { status: "uploading", error: null, upload: { done: 0, total: 0 }, expanded: true });
      try {
        const itemsWithBlobs = [
          ...selected.map((i) => ({ designId: i.designId, blankMockupId: i.mockupId, size: i.blob.size, selected: true, blob: i.blob })),
          ...extra.map((i) => ({ designId: i.designId, blankMockupId: i.mockupId, size: i.blob.size, selected: false, blob: i.blob })),
        ];
        const fingerprint = await runFingerprint(itemsWithBlobs, s.trashPrevious);
        const storageKey = `etsy-tool:mockup-retry:v1:${key}`;
        let stored: string | null = null;
        try { stored = window.sessionStorage.getItem(storageKeyForView(storageKey)); } catch { /* storage is optional */ }
        const checkpoint = readRunCheckpoint(stored, fingerprint)
          ?? readRunCheckpoint(JSON.stringify(retryCheckpoints.current.get(key) ?? null), fingerprint);
        const save = (value: RunCheckpoint) => {
          retryCheckpoints.current.set(key, value);
          try { window.sessionStorage.setItem(storageKeyForView(storageKey), JSON.stringify(value)); } catch { /* in-memory retry still works */ }
        };
        const forget = () => {
          retryCheckpoints.current.delete(key);
          try { window.sessionStorage.removeItem(storageKeyForView(storageKey)); } catch { /* storage is optional */ }
        };
        const current: RunCheckpoint = checkpoint ?? { runId: crypto.randomUUID(), fingerprint, phase: "uploading", savedAt: Date.now() };
        save(current);
        if (current.phase === "uploading") {
          const prep = await prepareMockupRunAction({
            targetShopId,
            skuId: sku.id,
            profileId: profile.id,
            origin: window.location.origin,
            trashPrevious: s.trashPrevious,
            runId: current.runId,
            items: itemsWithBlobs.map(({ blob, ...item }) => { void blob; return item; }),
          });
          if (!prep.ok) {
            if (prep.resetRun) forget();
            return fail(prep.error);
          }
          const targets: UploadTarget[] = prep.data.files.map((f) => ({
            rowId: f.rowId,
            key: renderKey(f.designId, f.blankMockupId),
            fileName: f.fileName,
            uploadUrl: f.uploadUrl,
            selected: f.selected,
          }));
          const alreadyDone = prep.data.completedCount;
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
            onProgress: (done, total) => patch(key, { upload: { done: done + alreadyDone, total: total + alreadyDone } }),
          });
          const selectedFailed = failed.filter((f) => f.target.selected);
          if (selectedFailed.length > 0) {
            return fail(t("mockupRun.uploadFailedN", { count: selectedFailed.length, error: selectedFailed[0].error }));
          }
          // If the final action's response is lost, retry it directly instead of preparing a new upload.
          save({ ...current, phase: "finalizing", savedAt: Date.now() });
        } else {
          patch(key, { upload: { done: itemsWithBlobs.length, total: itemsWithBlobs.length } });
        }
        const fin = await finalizeMockupRunAction({ runId: current.runId, trashPrevious: s.trashPrevious });
        if (!fin.ok) {
          if (fin.resetRun) forget();
          return fail(fin.error);
        }
        const result: FinalizeRunResult = fin.data;
        forget();
        releasePair(key);
        patch(key, { status: "done", result, order: [], error: null });
        toast.success(t(fin.data.listingCreated ? "mockupRun.pairCreated" : "mockupRun.pairUpdated", { sku: sku.code, profile: profile.name }));
        return { ok: true };
      } catch (err) {
        return fail(errMsg(err, t("mockupRun.uploadFailed")));
      }
    },
    [pairByKey, patch, releasePair, t, targetShopId],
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

  // --- Otomatik kip: kucuk turlarla ciz -> varsayilan secimle yukle -> gorselleri serbest birak ---
  const runAuto = useCallback(
    async (todo: string[], token: number) => {
      autoStop.current = false;
      setSummary(null);
      const stopped = () => token !== autoToken.current || autoStop.current;
      for (const chunk of chunkKeys(todo, AUTO_CHUNK)) {
        if (stopped()) return;
        const needRender = chunk.filter((k) => {
          const st = statesRef.current[k]?.status;
          return st === "unrendered" || st === "render-failed";
        });
        if (needRender.length > 0) {
          await renderAll(needRender);
          if (stopped()) return;
        }
        const entriesNow = chunk.map((k) => entryOf(k, statesRef.current[k]));
        const ready = new Set([...selectQueue(entriesNow, "all"), ...selectQueue(entriesNow, "failed")]);
        const upload = chunk.filter((k) => ready.has(k));
        if (upload.length > 0) {
          await startQueue(upload);
          if (stopRef.current.aborted) autoStop.current = true;
          if (stopped()) return;
        }
      }
      if (token !== autoToken.current) return;
      const all = Object.values(statesRef.current);
      setSummary({
        done: all.filter((x) => x.status === "done").length,
        failed: all.filter((x) => x.status === "failed" || x.status === "render-failed").length,
        skipped: all.filter((x) => x.status === "unrendered" || x.status === "ready").length,
      });
    },
    [renderAll, startQueue],
  );
  useEffect(() => {
    runAutoRef.current = runAuto;
  }, [runAuto]);
  // Otomatik kip: acilista cizim -> yukleme hattini baslatir (jeton, yukaridaki acilis etkisinde artirilir)
  useEffect(() => {
    if (autoRef.current) void runAutoRef.current(keys, autoToken.current);
  }, [keys]);

  function retryAuto() {
    const todo = keys.filter((k) => ["unrendered", "render-failed", "failed", "ready"].includes(states[k].status));
    const token = ++autoToken.current;
    void runAuto(todo, token);
  }

  const listingIds = useMemo(
    () => [...new Set(keys.flatMap((k) => (states[k]?.status === "done" && states[k].result ? [states[k].result!.listingId] : [])))],
    [keys, states],
  );
  useEffect(() => {
    onResultsRef.current?.({ listingIds, total: keys.length, done: counts.done, failed: counts.failed + counts["render-failed"], busy });
  }, [listingIds, keys.length, counts, busy]);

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
      <p className="text-sm text-muted-foreground">{auto ? t("mockupRun.introAuto") : t("mockupRun.introManual")}</p>

      {mode === "rendering" && (
        <div className="space-y-2 rounded-xl border p-3">
          <ProgressBar done={renderProg.pair - 1 + (renderProg.total > 0 ? renderProg.done / renderProg.total : 0)} total={renderProg.pairs || 1} />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="tabular-nums text-muted-foreground">
              {t("mockupRun.rendering", { pair: Math.max(1, renderProg.pair), pairs: renderProg.pairs })}
              {renderProg.total > 0 ? ` · ${t("mockupRun.renderImages", { done: renderProg.done, total: renderProg.total })}` : ` · ${t("mockupRun.planPreparing")}`}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                autoStop.current = true;
                ctxRef.current?.ac.abort();
              }}
            >
              <Square /> {t("mockupRun.cancel")}
            </Button>
          </div>
        </div>
      )}

      {mode === "idle" && toRender.length > 0 && !auto && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm">
          <span className="text-muted-foreground">{t("mockupRun.notRendered", { count: toRender.length })}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void renderAll(toRender)}>
            <RotateCcw /> {t("mockupRun.renderRest")}
          </Button>
        </div>
      )}

      <div className="space-y-3 rounded-xl border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="tabular-nums text-muted-foreground">
            {t("mockupRun.doneOf", { done: counts.done, total: keys.length })}
            {counts.failed + counts["render-failed"] > 0 ? ` · ${t("mockupRun.errorsN", { count: counts.failed + counts["render-failed"] })}` : ""}
            {totalMb > 0 ? ` · ${t("mockupRun.memory", { mb: totalMb.toFixed(0) })}` : ""}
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
                {t("mockupRun.pairProgress", { i: Math.min(queue.index + 1, queue.keys.length), n: queue.keys.length })}
                {(curUpload?.total ?? 0) > 0 ? ` · ${t("mockupRun.fileProgress", { done: curUpload?.done ?? 0, total: curUpload?.total ?? 0 })}` : ""}
                {curUpload && curUpload.total === 0 ? ` · ${t("mockupRun.preparing")}` : ""}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  stopRef.current.aborted = true;
                  autoStop.current = true;
                }}
              >
                <Square /> {t("mockupRun.stopAfterCurrent")}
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
                  {b.reason === "over" ? t("mockupRun.blockedOver", { max: MAX_LISTING_IMAGES }) : t("mockupRun.blockedEmpty")}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {(!auto || showGrid) && (
            <Button type="button" disabled={mode !== "idle" || allQueue.length === 0} onClick={() => void startQueue(allQueue)}>
              {mode === "uploading" ? <Loader2 className="animate-spin" /> : <UploadCloud />}
              {t("mockupRun.uploadAll", { count: allQueue.length })}
            </Button>
          )}
          {(!auto || showGrid) && failedQueue.length > 0 && (
            <Button type="button" variant="outline" disabled={mode !== "idle"} onClick={() => void startQueue(failedQueue)}>
              <RotateCcw /> {t("mockupRun.retryFailed", { count: failedQueue.length })}
            </Button>
          )}
          {auto && mode === "idle" && counts.done < keys.length && (
            <Button type="button" disabled={mode !== "idle"} onClick={retryAuto}>
              <RotateCcw /> {t("mockupRun.resume")}
            </Button>
          )}
          {auto && (
            <Button type="button" variant="outline" size="sm" onClick={() => setShowGrid((v) => !v)} aria-pressed={showGrid}>
              <SlidersHorizontal /> {showGrid ? t("mockupRun.hideDetails") : t("mockupRun.showDetails")}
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
              {t("mockupRun.summaryDone", { count: summary.done })}
              {summary.failed > 0 ? `, ${t("mockupRun.summaryFailed", { count: summary.failed })}` : ""}
              {summary.skipped > 0 ? `, ${t("mockupRun.summarySkipped", { count: summary.skipped })}` : ""}.
            </span>
          </p>
        )}
      </div>

      {auto && !showGrid && <CompactList pairs={pairs} states={states} keys={keys} />}

      {(!auto || showGrid) && (
        <FilterBar
          options={filterOptions}
          filters={filters}
          onChange={setFilters}
          disabled={mode !== "idle" || editableKeys.length === 0}
          onSelectAll={() => editableKeys.forEach((k) => bulk(k, "select"))}
          onClearAll={() => editableKeys.forEach((k) => bulk(k, "clear"))}
        />
      )}

      <div className={cn("space-y-3", auto && !showGrid && "hidden")}>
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

const STATUS_KEY = {
  unrendered: "mockupRun.status.unrendered",
  rendering: "mockupRun.status.rendering",
  "render-failed": "mockupRun.status.error",
  ready: "mockupRun.status.ready",
  uploading: "mockupRun.status.uploading",
  done: "mockupRun.status.done",
  failed: "mockupRun.status.error",
} as const;

function StatusChip({ status }: { status: PairStatus }) {
  const t = useT();
  const bad = status === "failed" || status === "render-failed";
  return <Badge variant={bad ? "destructive" : status === "done" ? "default" : "secondary"}>{t(STATUS_KEY[status])}</Badge>;
}

/** Otomatik kipte (ayrintili secim kapaliyken) her cift icin tek satirlik durum. */
function CompactList({ pairs, states, keys }: { pairs: RunPair[]; states: Record<string, PairState>; keys: string[] }) {
  const t = useT();
  return (
    <ul className="divide-y rounded-xl border" data-testid="run-compact">
      {pairs.map((p, i) => {
        const s = states[keys[i]];
        if (!s) return null;
        return (
          <li key={keys[i]} className="flex flex-wrap items-center gap-2 p-2.5 text-sm">
            <span className="font-mono font-medium">{p.sku.code}</span>
            <span className="text-muted-foreground">×</span>
            <span className="min-w-0 truncate">{p.profile.name}</span>
            <span className="ml-auto flex items-center gap-2">
              {s.status === "uploading" && s.upload.total > 0 && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  {s.upload.done}/{s.upload.total}
                </span>
              )}
              {s.status === "rendering" && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
              <StatusChip status={s.status} />
              {s.status === "done" && s.result && (
                <Link href={`/listings/${s.result.listingId}`} className="text-xs underline underline-offset-4">
                  {t("mockupRun.openListing")}
                </Link>
              )}
            </span>
            {s.error && <p className="basis-full text-xs text-destructive">{s.error.message}</p>}
            {s.status === "render-failed" && s.error?.noMockups && (
              <Link href={`/profiles/${p.profile.id}`} className="basis-full text-xs underline underline-offset-4">
                {t("mockupRun.goProfileMockups")}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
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
  const t = useT();
  const { sku, profile } = pair;
  const { status, plan, images, order, error, notes, result, upload } = state;
  const editable = idle && (status === "ready" || status === "failed");
  const budget = listingBudget(plan?.fixedPhotos.length ?? 0, order.length);
  const folderPath = plan ? `JVS - Listing Tool / ${plan.sku.sectionName} / ${sku.code} / ${sanitizeName(profile.name, 120) || t("mockupRun.profileFallback")}` : null;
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
              {t("mockupRun.card.meta", { designs: sku.designCount, blanks: profile.mockupCount, fixed: profile.fixedCount })}
              {profile.hasVideo ? ` · ${t("mockupRun.card.video")}` : ""}
              {showBody ? ` · ${t("mockupRun.card.selected", { count: order.length })}` : ""}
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
                    {t("mockupRun.goProfileMockups")}
                  </Link>
                )}
              </div>
            </div>
          )}

          {(status === "render-failed" || status === "unrendered") && (
            <Button type="button" variant="outline" size="sm" disabled={!idle} onClick={onRerender}>
              {status === "render-failed" ? t("mockupRun.card.reRender") : t("mockupRun.card.render")}
            </Button>
          )}

          {status === "rendering" && <p className="text-sm text-muted-foreground">{t("mockupRun.card.rendering")}</p>}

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
                {filtersActive ? t("mockupRun.card.selectFiltered") : t("mockupRun.card.selectAll")}
              </Button>
              <Button type="button" variant="outline" size="xs" disabled={!editable} onClick={() => onBulk("clear")} data-testid="clear-visible">
                {filtersActive ? t("mockupRun.card.clearFiltered") : t("mockupRun.card.clear")}
              </Button>
              {filtersActive && (
                <span data-testid="visible-count">
                  {t("mockupRun.card.visibleCount", { visible: visible.size, total: images.size })}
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
                <h3 className="text-sm font-medium">{t("mockupRun.card.orderInListing")}</h3>
                <span
                  className={cn("text-sm font-semibold tabular-nums", budget.over ? "text-destructive" : "text-foreground")}
                  aria-label={t("mockupRun.card.selectedCountAria")}
                >
                  {budget.total}/{budget.limit}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("mockupRun.card.orderSummary", { mockups: order.length, fixed: budget.fixed })}
                {plan.video ? ` · ${t("mockupRun.card.videoAdded")}` : ""}.{" "}
                {t(plan.profile.fixedPhotosPosition === "before" ? "mockupRun.card.fixedBefore" : "mockupRun.card.fixedAfter")}
              </p>
              {orderedList.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("mockupRun.card.noneSelected")}</p>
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
                            <span className="min-w-0 flex-1 truncate">{t("mockupRun.card.fixedPhoto", { name: entry.item.fileName })}</span>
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
                            {img ? t("mockupRun.card.imageLabel", { n: img.designNumber, color: img.colorValue, view: img.viewLabel }) : entry.item}
                          </span>
                          {img && primaryIds.has(img.mockupId) && (
                            <span className="flex items-center gap-0.5 text-xs text-amber-600 dark:text-amber-400" title={t("mockupRun.card.primaryTitle")}>
                              <Star className="size-3.5 fill-current" /> {t("mockupRun.card.primaryShort")}
                            </span>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("mockupRun.card.moveUp")}
                            disabled={!editable || idx === 0}
                            onClick={() => onMove(idx, -1)}
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("mockupRun.card.moveDown")}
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
                  {t("mockupRun.card.overBudget", { limit: budget.limit })}
                </p>
              )}

              <div className="space-y-2 border-t pt-3">
                {folderPath && <p className="text-xs text-muted-foreground">{t("mockupRun.card.driveFolder", { path: folderPath })}</p>}
                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={state.saveUnselected}
                    disabled={!editable}
                    onCheckedChange={(v) => onSetOption({ saveUnselected: v === true })}
                    aria-label={t("mockupRun.card.saveUnselected")}
                  />
                  {t("mockupRun.card.saveUnselected")}
                </label>
                {plan.previousCount > 0 && (
                  <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                    <Checkbox
                      checked={state.trashPrevious}
                      disabled={!editable}
                      onCheckedChange={(v) => onSetOption({ trashPrevious: v === true })}
                      aria-label={t("mockupRun.card.trashPrevious")}
                    />
                    {t("mockupRun.card.trashPreviousCount", { count: plan.previousCount })}
                  </label>
                )}
                {plan.listing && (
                  <p className="text-xs text-muted-foreground">
                    {t("mockupRun.card.listingExists")}
                  </p>
                )}
              </div>

              {status === "uploading" && (
                <div className="space-y-1">
                  <ProgressBar done={upload.done} total={upload.total || 1} />
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {upload.total === 0 ? t("mockupRun.card.uploadPreparing") : t("mockupRun.card.uploading", { done: upload.done, total: upload.total })}
                  </p>
                </div>
              )}
              <Button type="button" variant="outline" size="sm" disabled={!canUploadOne || order.length === 0 || budget.over} onClick={onUploadOne}>
                {status === "uploading" ? <Loader2 className="animate-spin" /> : <UploadCloud />}
                {t("mockupRun.card.uploadOne")}
              </Button>
            </div>
          )}

          {status === "done" && result && (
            <div className="space-y-3 rounded-xl border border-primary/40 p-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4 text-primary" />
                {t(result.listingCreated ? "mockupRun.card.draftCreated" : "mockupRun.card.draftUpdated", { count: result.imageCount })}
                {result.hasVideo ? ` ${t("mockupRun.card.plusVideo")}` : ""}.
              </p>
              {result.trashed > 0 && <p className="text-muted-foreground">{t("mockupRun.card.trashed", { count: result.trashed })}</p>}
              {result.warnings.length > 0 && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <Link href={`/listings/${result.listingId}`} className={buttonVariants({ size: "sm" })}>
                  {t("mockupRun.openListing")}
                </Link>
                <Link href="/listings?view=table&sync=unsynced" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("mockupRun.openInTable")}
                </Link>
                <Button type="button" variant="outline" size="sm" disabled={!idle} onClick={onRerender}>
                  {t("mockupRun.card.regenerate")}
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
  const t = useT();
  const primaryIds = new Set(plan.mockups.filter((m) => m.isPrimary).map((m) => m.id));
  return (
    <div className="space-y-5">
      {plan.designs.map((d) => {
        const list = [...images.values()].filter((i) => i.designId === d.id && visible.has(i.key));
        if (list.length === 0) return null;
        return (
          <section key={d.id} className="space-y-2">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
              {t("mockupRun.grid.design", { n: d.number })}
              <span className="text-xs font-normal text-muted-foreground">{t(`mockupRun.tone.${d.inkTone}` as TranslationKey)}</span>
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
                    <img src={img.url} alt={t("mockupRun.card.imageLabel", { n: img.designNumber, color: img.colorValue, view: img.viewLabel })} className="aspect-[4/5] w-full bg-muted object-contain" />
                    <span className="absolute left-2 top-2 rounded-md bg-background/90 p-1 shadow-sm">
                      <Checkbox
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={() => onToggle(img.key)}
                        aria-label={t("mockupRun.grid.addToListing", { n: img.designNumber, color: img.colorValue, view: img.viewLabel })}
                      />
                    </span>
                    {checked && (
                      <span className="absolute right-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground">
                        {pos + 1}
                      </span>
                    )}
                    {primaryIds.has(img.mockupId) && (
                      <span className="absolute bottom-12 left-2 flex items-center gap-0.5 rounded-md bg-background/90 px-1.5 py-0.5 text-[11px] font-medium text-amber-600 shadow-sm dark:text-amber-400">
                        <Star className="size-3 fill-current" /> {t("mockupRun.grid.primaryImage")}
                      </span>
                    )}
                    <span className="space-y-0.5 p-2 text-xs">
                      <span className="block font-medium">{t("mockupRun.grid.design", { n: img.designNumber })}</span>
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
  const t = useT();
  const valueLabel = useValueLabel();
  const dims: { key: keyof MockupFilters; label: string }[] = [
    { key: "garmentTypes", label: t("mockupRun.filters.garmentType") },
    { key: "genders", label: t("mockupRun.filters.gender") },
    { key: "views", label: t("mockupRun.filters.view") },
    { key: "placements", label: t("mockupRun.filters.placement") },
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
              labels={Object.fromEntries(options[d.key].map((v) => [v, valueLabel(v)]))}
              placeholder={t("mockupRun.filters.all")}
            />
          </div>
        ))}
        {active && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(EMPTY_MOCKUP_FILTERS)}>
            {t("mockupRun.filters.clear")}
          </Button>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onSelectAll}>
            {active ? t("mockupRun.filters.selectFilteredAll") : t("mockupRun.card.selectAll")}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onClearAll}>
            {active ? t("mockupRun.filters.clearFilteredAll") : t("mockupRun.filters.clearAll")}
          </Button>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("mockupRun.filters.note")}
      </p>
    </div>
  );
}
