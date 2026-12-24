"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { DynamicDataSheetGrid, type DataSheetGridRef } from "react-datasheet-grid";
import "react-datasheet-grid/dist/style.css";
import { toast } from "sonner";
import {
  ChevronDown,
  Columns3,
  Copy,
  Download,
  Loader2,
  PencilRuler,
  Plus,
  Save,
  Search,
  Send,
  Link2,
  Lock,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { deleteBulkListingsAction, getBulkLibraryTagsAction, saveBulkRowsAction, setBulkAdsAction } from "@/app/(dashboard)/bulk/actions";
import { useT } from "@/lib/i18n/client";
import { clearSelection, setUnsavedCount, useListingSelection } from "@/lib/listings/selection-store";
import { ListingCopyDialog } from "@/components/listings/listing-copy-dialog";
import { applyPatchToRows, libraryTagsPatch, skippedSummary } from "./apply-patch";
import { downloadListingsExport } from "./export-client";
import { relinkListingsAction } from "@/app/(dashboard)/listings/actions";
import {
  COLUMNS,
  COLUMN_KEYS,
  normSku,
  validateRows,
  type BulkRow,
  type ColumnKey,
} from "@/lib/bulk/columns";
import type { Option, TaxonomyOption } from "@/lib/etsy/options";
import type { ListingOrigin, LockGroup, SyncStatus } from "@/lib/listing-types";
import { cn } from "@/lib/utils";
import { BIG_DELETE_ITEM_THRESHOLD, CONFIRM_WORD } from "@/lib/trash/confirm";
import type { ReadinessSummary } from "@/components/readiness/readiness-badge";
import { BulkEditDialog, type BulkEditKind, type PatchFn } from "./bulk-edit-dialog";
import { buildColumns, buildGutter } from "./grid-columns";
import { ImportDialog } from "./import-dialog";
import { PushDialog, type PushTarget } from "./push-dialog";
import { PlanDialog } from "@/components/listings/plan-dialog";
import {
  ETSY_BULK_PUSH_DISABLED_MESSAGE,
  ETSY_BULK_PUSH_ENABLED,
  ETSY_WRITES_DISABLED_MESSAGE,
  ETSY_WRITES_ENABLED,
} from "@/lib/etsy/write-guard";
import { TaxonomyDialog } from "./taxonomy-picker";
import {
  gridRowFromSaved,
  newGridRow,
  sameValues,
  valuesOf,
  type ErrorsByKey,
  type GridRow,
} from "./types";

export type InitialRow = {
  id: string;
  values: BulkRow;
  sync: SyncStatus;
  syncError: string | null;
  locks: LockGroup[];
  profileId: string | null;
  origin: ListingOrigin;
  readiness?: ReadinessSummary;
};

export type BulkOptions = {
  shipping: Option[];
  returns: Option[];
  taxonomy: TaxonomyOption[];
  error: string | null;
};

const HIDDEN_STORAGE_KEY = "bulk-hidden-columns-v1";
const SAVE_CHUNK = 25;

function defaultHidden(): Set<ColumnKey> {
  return new Set(COLUMNS.filter((c) => "hiddenByDefault" in c && c.hiddenByDefault).map((c) => c.key as ColumnKey));
}

function loadHidden(): Set<ColumnKey> {
  try {
    const raw = window.localStorage.getItem(HIDDEN_STORAGE_KEY);
    if (raw) {
      const arr: unknown = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.filter((k): k is ColumnKey => COLUMN_KEYS.includes(k as ColumnKey)));
    }
  } catch {
    // localStorage kullanilamiyor; varsayilanlar
  }
  return defaultHidden();
}

function copySku(sku: string): string {
  const base = sku.trim();
  return `${base}-kopya`.slice(0, 32);
}

export function BulkGrid({
  initialRows,
  options,
  truncated = false,
  openImport = false,
}: {
  initialRows: InitialRow[];
  options: BulkOptions;
  /** Yukleme siniri asildi: yalnizca ilk satirlar gosteriliyor */
  truncated?: boolean;
  /** Dosya Ice Aktar penceresini ac (menu: ?import=1) */
  openImport?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const gridRef = useRef<DataSheetGridRef>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [rows, setRows] = useState<GridRow[]>(() =>
    initialRows.map((r) => gridRowFromSaved(r.id, r.values, r.sync, r.syncError, r.locks, r.profileId, r.origin, r.readiness)),
  );
  const [selected, setSelected] = useListingSelection();
  const [hidden, setHidden] = useState<Set<ColumnKey>>(loadHidden);
  const [gridHeight, setGridHeight] = useState(520);
  const [wide, setWide] = useState(true);

  const [importOpen, setImportOpen] = useState(openImport);
  // Sayfa acikken menuden "Ice aktar" secilirse (?import=1) pencere acilir
  const [prevOpenImport, setPrevOpenImport] = useState(openImport);
  if (openImport !== prevOpenImport) {
    setPrevOpenImport(openImport);
    if (openImport) setImportOpen(true);
  }
  const [editKind, setEditKind] = useState<BulkEditKind | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [deleteKeys, setDeleteKeys] = useState<string[] | null>(null);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleting, setDeleting] = useBusyState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [saving, setSaving] = useBusyState(false);
  const [relinkOpen, setRelinkOpen] = useState(false);
  const [relinkApply, setRelinkApply] = useState(true);
  const [relinking, setRelinking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);

  const rowsRef = useRef(rows);
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  // --- Turetilmis degerler ---
  const errors = useMemo<ErrorsByKey>(() => {
    const list = validateRows(rows, t);
    const map: ErrorsByKey = {};
    rows.forEach((r, i) => {
      if (Object.keys(list[i]).length > 0) map[r._key] = list[i];
    });
    return map;
  }, [rows, t]);

  const errorRowCount = Object.keys(errors).length;
  const errorCellCount = useMemo(
    () => Object.values(errors).reduce((n, e) => n + Object.keys(e).length, 0),
    [errors],
  );
  // Magazadan iceri aktarilan satirlar salt okunur: kaydedilmez, toplu degisikliklere ve Etsy gonderimine girmez.
  const dirtyRows = useMemo(() => rows.filter((r) => r._status !== "clean" && r._origin !== "imported"), [rows]);
  const importedTotal = useMemo(() => rows.filter((r) => r._origin === "imported").length, [rows]);
  const dirtyCount = dirtyRows.length;
  const selectedRows = useMemo(() => rows.filter((r) => selected.has(r._key)), [rows, selected]);
  const selectedUnsaved = selectedRows.filter((r) => r._status !== "clean" || !r._id);
  const selectedEditable = useMemo(() => selectedRows.filter((r) => r._origin !== "imported"), [selectedRows]);
  const lockedSelected = useMemo(() => selectedRows.filter((r) => r._id && r._locks.length > 0), [selectedRows]);
  const lockedTotal = useMemo(() => rows.filter((r) => r._locks.length > 0).length, [rows]);
  const taxonomyPaths = useMemo(() => new Map(options.taxonomy.map((t) => [t.id, t.path])), [options.taxonomy]);
  const gridSkus = useMemo(() => new Set(rows.map((r) => normSku(r.sku)).filter(Boolean)), [rows]);

  // --- Yan etkiler ---
  useEffect(() => {
    try {
      window.localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify([...hidden]));
    } catch {
      // yok say
    }
  }, [hidden]);

  useEffect(() => {
    function resize() {
      setGridHeight(Math.max(340, window.innerHeight - 290));
      setWide(window.innerWidth >= 900);
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  // Filtre/gorunum degistirme uyarisi icin kaydedilmemis sayisini paylasilan depoya yazar
  useEffect(() => {
    setUnsavedCount(dirtyCount);
    return () => setUnsavedCount(0);
  }, [dirtyCount]);

  // Menu: "Ice aktar" -> ?import=1; pencere acilir ve parametre adresten kaldirilir
  useEffect(() => {
    if (!openImport) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("import");
    const qs = params.toString();
    router.replace(qs ? `/listings?${qs}` : "/listings", { scroll: false });
  }, [openImport, router]);

  useEffect(() => {
    if (dirtyCount === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirtyCount]);

  // --- Satir islemleri ---
  const toggleRow = useCallback((key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, [setSelected]);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r._key));
  const selectAllHeader = (
    <div className="flex w-full items-center gap-2 text-xs">
      <span className="w-6 shrink-0" />
      <input
        type="checkbox"
        className="dsg-checkbox shrink-0"
        aria-label={t("bulk.selectAll")}
        checked={allSelected}
        onMouseDown={(e) => {
          e.stopPropagation();
          setSelected(allSelected ? new Set() : new Set(rowsRef.current.map((r) => r._key)));
        }}
        onChange={() => null}
      />
      <span className="truncate">{t("bulk.gutterHeader")}</span>
    </div>
  );

  const visibleKeys = useMemo(() => COLUMN_KEYS.filter((k) => !hidden.has(k)), [hidden]);

  const colArgs = {
    visibleKeys,
    errors,
    selected,
    toggleRow,
    selectAllHeader,
    taxonomyPaths,
    openTaxonomy: setPickerFor,
    t,
  };
  const columns = useMemo(
    () => buildColumns(colArgs),
    // selectAllHeader her render yeniden olusur; yalnizca ilgili durumlara bagli tutulur
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleKeys, errors, selected, toggleRow, taxonomyPaths, allSelected, t],
  );
  const gutter = useMemo(
    () => buildGutter({ ...colArgs, wide }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleKeys, errors, selected, toggleRow, taxonomyPaths, allSelected, wide, t],
  );

  function handleChange(next: GridRow[]) {
    const current = rowsRef.current;
    const prevByKey = new Map(current.map((r) => [r._key, r]));
    const nextKeys = new Set(next.map((r) => r._key));

    const processed = next.map((r) => {
      const prev = prevByKey.get(r._key);
      if (!prev || prev === r || sameValues(prev, r)) return r;
      // Ads yalnizca yerel takip: kayitli satirda tek basina degisirse hemen yazilir (satir "degisti" olmaz, ilan "gonderilmeli" olmaz)
      if (prev._id && prev.ads !== r.ads && COLUMN_KEYS.every((k) => k === "ads" || prev[k] === r[k])) {
        const on = r.ads.trim().toUpperCase() === "TRUE";
        void setBulkAdsAction([prev._id], on).then((res) => {
          if (!res.ok) toast.error(res.error);
        });
        return { ...prev, ads: on ? "TRUE" : "FALSE" };
      }
      if (prev._origin === "imported") return prev; // salt okunur: her turlu degisiklik (yapistirma, silme) geri alinir
      return { ...r, _status: r._status === "clean" ? ("modified" as const) : r._status, _saveError: null };
    });

    // Kayitli satirlar tablodan silinemez; once onay istenir
    const removedSaved = current
      .map((r, index) => ({ r, index }))
      .filter(({ r }) => !nextKeys.has(r._key) && r._id);
    if (removedSaved.length > 0) {
      for (const { r, index } of removedSaved) processed.splice(Math.min(index, processed.length), 0, r);
      setDeleteKeys(removedSaved.map(({ r }) => r._key));
    }
    setRows(processed);
    setSelected((prev) => {
      const live = new Set(processed.map((r) => r._key));
      const out = new Set([...prev].filter((k) => live.has(k)));
      return out.size === prev.size ? prev : out;
    });
  }

  function addRow() {
    const row = newGridRow();
    const index = rowsRef.current.length;
    setRows((prev) => [...prev, row]);
    setTimeout(() => {
      gridRef.current?.setActiveCell({ col: 0, row: index });
    }, 50);
  }

  function duplicateSelected() {
    if (selectedRows.length === 0) return;
    const keys = new Set(selectedRows.map((r) => r._key));
    setRows((prev) => {
      const out: GridRow[] = [];
      for (const r of prev) {
        out.push(r);
        if (keys.has(r._key)) out.push(newGridRow({ ...valuesOf(r), sku: copySku(r.sku) }));
      }
      return out;
    });
    toast.success(t("bulk.toast.duplicated", { count: selectedRows.length }));
  }

  function requestDelete() {
    if (selectedRows.length === 0) return;
    setDeleteKeys(selectedRows.map((r) => r._key));
  }

  async function confirmDelete() {
    if (!deleteKeys) return;
    const keys = new Set(deleteKeys);
    const targets = rowsRef.current.filter((r) => keys.has(r._key));
    const savedIds = targets.map((r) => r._id).filter((x): x is string => Boolean(x));
    setDeleting(true);
    try {
      if (savedIds.length > 0) {
        const res = await deleteBulkListingsAction(savedIds, deleteTyped);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
      }
      setRows((prev) => prev.filter((r) => !keys.has(r._key)));
      setSelected((prev) => new Set([...prev].filter((k) => !keys.has(k))));
      toast.success(t("bulk.toast.deleted", { count: targets.length }));
      setDeleteKeys(null);
      setDeleteTyped("");
    } catch {
      toast.error(t("bulk.toast.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

  async function confirmRelink() {
    const ids = lockedSelected.map((r) => r._id as string);
    if (ids.length === 0) return;
    setRelinking(true);
    try {
      const res = await relinkListingsAction(ids, undefined, relinkApply);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        relinkApply && res.applied
          ? t("bulk.toast.relinkedApplied", { unlocked: res.unlocked, updated: res.applied.updated })
          : t("bulk.toast.relinked", { unlocked: res.unlocked }),
      );
      setRelinkOpen(false);
      // Degerler sunucuda degisti; tablo temiz oldugu icin yeniden yuklenir
      window.location.reload();
    } catch {
      toast.error(t("bulk.toast.relinkFailed"));
    } finally {
      setRelinking(false);
    }
  }

  // --- Ice aktarma ---
  function mergeImported(imported: BulkRow[]) {
    {
      const next = [...rowsRef.current];
      const indexBySku = new Map<string, number>();
      next.forEach((r, i) => {
        const k = normSku(r.sku);
        if (k && !indexBySku.has(k)) indexBySku.set(k, i);
      });
      const touched = new Set<string>();
      let updated = 0;
      let added = 0;
      let skippedImported = 0;
      for (const values of imported) {
        const k = normSku(values.sku);
        const idx = k ? indexBySku.get(k) : undefined;
        if (idx !== undefined && !touched.has(next[idx]._key)) {
          const cur = next[idx];
          if (cur._origin === "imported") {
            skippedImported++;
            continue;
          }
          next[idx] = { ...cur, ...values, ads: values.ads.trim() ? values.ads : cur.ads, _status: cur._status === "new" ? "new" : "modified", _saveError: null };
          touched.add(cur._key);
          updated++;
        } else {
          next.push(newGridRow(values));
          added++;
        }
      }
      setRows(next);
      toast.success(t("bulk.toast.imported", { added, updated }));
      if (skippedImported > 0) {
        toast.warning(t("bulk.toast.importSkipped", { count: skippedImported }));
      }
    }
  }

  // --- Toplu degisiklik ---
  async function setSelectedAds(enabled: boolean) {
    const targets = rowsRef.current.filter((r) => selected.has(r._key));
    const ids = targets.map((r) => r._id).filter((x): x is string => Boolean(x));
    if (ids.length > 0) {
      const res = await setBulkAdsAction(ids, enabled);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
    }
    const value = enabled ? "TRUE" : "FALSE";
    setRows((prev) =>
      prev.map((r) => {
        if (!selected.has(r._key) || r.ads === value) return r;
        if (r._id) return { ...r, ads: value };
        return r._origin === "imported" ? r : { ...r, ads: value };
      }),
    );
    toast.success(t(enabled ? "bulk.toast.adsOn" : "bulk.toast.adsOff", { count: targets.length }));
  }

  /** "Etiket kutuphanesini uygula (ekle)": secili kayitli uygulama ilanlarinin bolum + profil etiketlerini 13'e kadar ekler (tabloda; kaydedilmez). */
  async function applyLibraryTags() {
    const ids = rowsRef.current.filter((r) => selected.has(r._key) && r._id && r._origin !== "imported").map((r) => r._id as string);
    if (ids.length === 0) {
      toast.info(t("bulk.toast.noLibraryTargets"));
      return;
    }
    const res = await getBulkLibraryTagsAction(ids);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    applyPatch(libraryTagsPatch(res.tags, t));
  }

  function applyPatch(patch: PatchFn) {
    const outcome = applyPatchToRows(rowsRef.current, selected, patch, t);
    setRows(outcome.rows);
    if (outcome.skipped.length > 0) {
      toast.warning(t("bulk.toast.patchPartial", { changed: outcome.changed, skipped: outcome.skipped.length }), {
        description: skippedSummary(outcome.skipped),
        duration: 10000,
      });
    } else {
      toast.success(t("bulk.toast.patchDone", { count: outcome.changed }));
    }
  }

  // --- Kaydet ---
  const saveAll = useCallback(async (): Promise<boolean> => {
    const pending = rowsRef.current.filter((r) => r._status !== "clean" && r._origin !== "imported");
    if (pending.length === 0) {
      toast.info(t("bulk.toast.nothingToSave"));
      return true;
    }
    const list = validateRows(rowsRef.current, t);
    const invalidKeys = new Set(
      rowsRef.current.filter((_, i) => Object.keys(list[i]).length > 0).map((r) => r._key),
    );
    const valid = pending.filter((r) => !invalidKeys.has(r._key));
    const invalidCount = pending.length - valid.length;
    if (valid.length === 0) {
      toast.error(t("bulk.toast.invalidRows", { count: invalidCount }));
      return false;
    }

    setSaving(true);
    let savedCount = 0;
    let failed = 0;
    try {
      for (let i = 0; i < valid.length; i += SAVE_CHUNK) {
        const chunk = valid.slice(i, i + SAVE_CHUNK);
        const res = await saveBulkRowsAction(chunk.map((r) => ({ clientKey: r._key, id: r._id, row: valuesOf(r) })));
        if (!res.ok) {
          failed += chunk.length;
          const msg = res.error;
          setRows((prev) =>
            prev.map((r) => (chunk.some((c) => c._key === r._key) ? { ...r, _saveError: msg } : r)),
          );
          continue;
        }
        const byKey = new Map(res.results.map((x) => [x.clientKey, x]));
        setRows((prev) =>
          prev.map((r) => {
            const x = byKey.get(r._key);
            if (!x) return r;
            if (x.ok && x.id && x.row) {
              return {
                ...r,
                ...x.row,
                _id: x.id,
                _sync: x.syncStatus ?? r._sync ?? "local",
                _syncError: x.syncError ?? null,
                _locks: x.lockedGroups ?? r._locks,
                _ready: x.readiness ?? r._ready,
                _status: "clean" as const,
                _saveError: null,
              };
            }
            return { ...r, _saveError: x.error ?? t("bulk.toast.saveRowFailed") };
          }),
        );
        for (const x of res.results) {
          if (x.ok) savedCount++;
          else failed++;
        }
      }
    } catch {
      toast.error(t("bulk.toast.saveConnection"));
      return false;
    } finally {
      setSaving(false);
    }

    if (failed === 0 && invalidCount === 0) toast.success(t("bulk.toast.saved", { count: savedCount }));
    else
      toast.warning(t("bulk.toast.savedPartial", { count: savedCount }), {
        description: t("bulk.toast.savedPartialDetail", { failed, invalid: invalidCount }),
        duration: 8000,
      });
    return failed === 0 && invalidCount === 0;
  }, [t, setSaving]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveAll();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveAll]);

  // --- Disa aktarma ---
  async function exportExcel() {
    const savedIds = selectedRows.map((r) => r._id).filter((x): x is string => Boolean(x));
    if (selectedRows.length > 0 && savedIds.length < selectedRows.length) {
      toast.info(t("bulk.toast.exportUnsaved"));
    }
    if (selectedRows.length > 0 && savedIds.length === 0) return;
    setExporting(true);
    try {
      await downloadListingsExport(savedIds);
    } catch {
      toast.error(t("bulk.exportFailed"));
    } finally {
      setExporting(false);
    }
  }

  // --- Etsy'ye gonderme ---
  const pushTargets: PushTarget[] = selectedEditable
    .filter((r) => r._id)
    .map((r) => ({ id: r._id as string, sku: r.sku, title: r.title, state: r.state.trim().toLowerCase() || "draft" }));

  const onPushResult = useCallback((id: string, outcome: { ok: boolean; error?: string }) => {
    setRows((prev) =>
      prev.map((r) =>
        r._id === id
          ? outcome.ok
            ? { ...r, _sync: "synced" as const, _syncError: null }
            : { ...r, _sync: "error" as const, _syncError: outcome.error ?? "Could not send" }
          : r,
      ),
    );
  }, []);

  const pickerRow = pickerFor ? rows.find((r) => r._key === pickerFor) : undefined;
  const deleteRows = deleteKeys ? rows.filter((r) => deleteKeys.includes(r._key)) : [];
  const deleteSavedCount = deleteRows.filter((r) => r._id).length;
  const deleteImportedCount = deleteRows.filter((r) => r._origin === "imported").length;

  const selCount = selectedRows.length;
  const singleSaved = selectedRows.length === 1 && selectedRows[0]._id ? selectedRows[0] : null;
  const noSel = selCount === 0;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Arac cubugu (filtreler ve gorunum anahtari sayfa basliginda/ortak filtre cubugunda) */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <Upload /> {t("bulk.import")}
        </Button>
        <Button variant="outline" onClick={addRow}>
          <Plus /> {t("bulk.addRow")}
        </Button>
        <Button variant="outline" onClick={duplicateSelected} disabled={noSel}>
          <Copy /> {t("bulk.duplicate")}
        </Button>
        <Button
          variant="outline"
          onClick={() => setCopyOpen(true)}
          disabled={!singleSaved}
          title={singleSaved ? t("bulk.copyListingTitle") : t("bulk.copyListingOne")}
        >
          <Copy /> {t("bulk.copyListing")}
        </Button>
        <Button variant="outline" onClick={requestDelete} disabled={noSel} title={t("bulk.deleteTitle")}>
          <Trash2 /> {t("bulk.delete")}
        </Button>
        <Button variant="outline" onClick={() => setRelinkOpen(true)} disabled={lockedSelected.length === 0} title={t("bulk.relinkTitle")}>
          <Link2 /> {t("bulk.relink")}
          {lockedSelected.length > 0 ? ` (${lockedSelected.length})` : ""}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" disabled={noSel} />}>
            <PencilRuler /> {t("bulk.bulkEdit")} <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("bulk.rowsSelected", { count: selCount })}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setEditKind("price")}>{t("bulk.menu.price")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("quantity")}>{t("bulk.menu.quantity")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("tags")}>{t("bulk.menu.tags")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void applyLibraryTags()}>{t("bulk.menu.libraryTags")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("category")}>{t("bulk.menu.category")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditKind("state")}>{t("bulk.menu.state")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("who_made")}>{t("bulk.menu.whoMade")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("when_made")}>{t("bulk.menu.whenMade")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditKind("shipping")}>{t("bulk.menu.shipping")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("return")}>{t("bulk.menu.return")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void setSelectedAds(true)}>{t("bulk.menu.adsOn")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void setSelectedAds(false)}>{t("bulk.menu.adsOff")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <Columns3 /> {t("bulk.columnsMenu")} <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-96 w-60 overflow-y-auto">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("bulk.visibleColumns")}</DropdownMenuLabel>
            </DropdownMenuGroup>
            {COLUMNS.filter((c) => !("frozen" in c && c.frozen)).map((c) => (
              <DropdownMenuCheckboxItem
                key={c.key}
                checked={!hidden.has(c.key as ColumnKey)}
                closeOnClick={false}
                onCheckedChange={(checked) =>
                  setHidden((prev) => {
                    const next = new Set(prev);
                    if (checked) next.delete(c.key as ColumnKey);
                    else next.add(c.key as ColumnKey);
                    return next;
                  })
                }
              >
                {t(`bulk.columns.${c.key as ColumnKey}`)}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setHidden(defaultHidden())}>{t("bulk.resetColumns")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void exportExcel()} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />} {t("bulk.export")}
          </Button>
          <Button
            variant="outline"
            onClick={() => setPlanOpen(true)}
            disabled={selectedEditable.filter((r) => r._id).length === 0 || dirtyCount > 0}
            title={t("bulk.planTitle")}
          >
            <Search /> {t("bulk.plan")}
          </Button>
          <Button
            variant="outline"
            onClick={() => setPushOpen(true)}
            disabled={selectedEditable.length === 0 || !ETSY_WRITES_ENABLED || !ETSY_BULK_PUSH_ENABLED}
            title={
              !ETSY_WRITES_ENABLED
                ? ETSY_WRITES_DISABLED_MESSAGE
                : !ETSY_BULK_PUSH_ENABLED
                  ? ETSY_BULK_PUSH_DISABLED_MESSAGE
                  : t("bulk.pushTitle")
            }
          >
            <Send /> {t("bulk.pushButton")}
          </Button>
          <Button onClick={() => void saveAll()} busy={saving} disabled={dirtyCount === 0 || saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />} {t("bulk.save", { count: dirtyCount })}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="tabular-nums">{t("bulk.rowCount", { count: rows.length })}</span>
        <span className="tabular-nums">{t("bulk.selectedCount", { count: selCount })}</span>
        {selCount > 0 && (
          <button type="button" className="text-primary hover:underline" onClick={clearSelection}>
            {t("bulk.clearSelection")}
          </button>
        )}
        {truncated && <span className="text-amber-700 dark:text-amber-400">{t("bulk.truncated", { max: rows.length })}</span>}
        {importedTotal > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums" title={t("bulk.importedTitle")}>
            <Lock className="size-3.5" /> {t("bulk.importedCount", { count: importedTotal })}
          </span>
        )}
        {lockedTotal > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums text-amber-700 dark:text-amber-400" title={t("bulk.lockedTitle")}>
            <Lock className="size-3.5" /> {t("bulk.lockedCount", { count: lockedTotal })}
          </span>
        )}
        <span className={cn("tabular-nums", errorRowCount > 0 && "font-medium text-destructive")} title={t("bulk.errorsHint")}>
          {errorRowCount > 0 ? t("bulk.errorsCount", { rows: errorRowCount, cells: errorCellCount }) : t("bulk.noErrors")}
        </span>
        {options.error && (
          <span className="text-amber-700 dark:text-amber-400" title={options.error}>
            {t("bulk.optionsFailed")}
          </span>
        )}
        <span className="hidden md:inline">{t("bulk.pasteHint")}</span>
      </div>

      {/* Tablo */}
      <div
        ref={wrapperRef}
        className="bulk-grid relative min-w-0 max-w-full overflow-hidden rounded-xl border"
        data-testid="bulk-grid"
      >
        <DynamicDataSheetGrid<GridRow>
          ref={gridRef}
          value={rows}
          onChange={handleChange}
          columns={columns}
          rowKey="_key"
          height={gridHeight}
          rowHeight={36}
          headerRowHeight={36}
          gutterColumn={gutter}
          addRowsComponent={false}
          createRow={() => newGridRow()}
          duplicateRow={({ rowData }) => newGridRow({ ...valuesOf(rowData), sku: copySku(rowData.sku) })}
          rowClassName={({ rowData }) =>
            cn(
              rowData._status === "new" && "bulk-row-new",
              rowData._status === "modified" && "bulk-row-modified",
              rowData._origin === "imported" && "opacity-75",
              selected.has(rowData._key) && "bulk-row-selected",
            ) || undefined
          }
        />
        {saving && <div className="absolute inset-0 z-50 cursor-progress bg-background/40" aria-hidden />}
        {rows.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-16 text-center text-sm text-muted-foreground">{t("bulk.empty")}</div>
        )}
      </div>

      <ImportDialog open={importOpen} onOpenChange={setImportOpen} gridSkus={gridSkus} onImport={mergeImported} />

      <BulkEditDialog
        kind={editKind}
        count={selCount}
        shipping={options.shipping}
        returns={options.returns}
        taxonomy={options.taxonomy}
        onClose={() => setEditKind(null)}
        onApply={applyPatch}
      />

      <TaxonomyDialog
        open={pickerFor !== null && Boolean(pickerRow)}
        onOpenChange={(o) => !o && setPickerFor(null)}
        options={options.taxonomy}
        onPick={(id) => {
          const key = pickerFor;
          setPickerFor(null);
          if (!key) return;
          setRows((prev) =>
            prev.map((r) =>
              r._key === key
                ? { ...r, taxonomy_id: String(id), _status: r._status === "clean" ? "modified" : r._status }
                : r,
            ),
          );
        }}
      />

      {copyOpen && singleSaved && (
        <ListingCopyDialog listingId={singleSaved._id as string} title={singleSaved.title} open onClose={() => setCopyOpen(false)} />
      )}

      <Dialog open={deleteKeys !== null} onOpenChange={(o) => !o && !deleting && setDeleteKeys(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t(deleteImportedCount > 0 ? "bulk.deleteDialog.titleRemove" : "bulk.deleteDialog.titleDelete", { count: deleteRows.length })}
            </DialogTitle>
            <DialogDescription>
              {deleteImportedCount > 0 ? `${t("bulk.deleteDialog.imported", { count: deleteImportedCount })} ` : ""}
              {deleteSavedCount > 0 ? `${t("bulk.deleteDialog.saved", { count: deleteSavedCount })} ` : ""}
              {deleteRows.length - deleteSavedCount > 0 ? `${t("bulk.deleteDialog.unsaved", { count: deleteRows.length - deleteSavedCount })} ` : ""}
              {t("bulk.deleteDialog.trash")}
            </DialogDescription>
          </DialogHeader>
          {deleteSavedCount >= BIG_DELETE_ITEM_THRESHOLD && (
            <div className="space-y-1.5">
              <label htmlFor="bulk-delete-confirm" className="block text-sm">
                {t("bulk.deleteDialog.confirmPrefix", { count: deleteSavedCount })}{" "}
                <span className="rounded bg-muted px-1 font-mono font-semibold">{CONFIRM_WORD}</span>
              </label>
              <Input id="bulk-delete-confirm" value={deleteTyped} onChange={(e) => setDeleteTyped(e.target.value)} autoComplete="off" disabled={deleting} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteKeys(null)}>
              {t("bulk.cancel")}
            </Button>
            <Button variant="destructive" disabled={deleting || (deleteSavedCount >= BIG_DELETE_ITEM_THRESHOLD && deleteTyped.trim().toUpperCase().replace("İ", "I") !== CONFIRM_WORD)} onClick={() => void confirmDelete()}>
              {deleting && <Loader2 className="animate-spin" />} {t("bulk.deleteDialog.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={relinkOpen} onOpenChange={(o) => !o && !relinking && setRelinkOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("bulk.relinkDialog.title", { count: lockedSelected.length })}</DialogTitle>
            <DialogDescription>{t("bulk.relinkDialog.description")}</DialogDescription>
          </DialogHeader>
          {dirtyCount > 0 && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">{t("bulk.relinkDialog.saveFirst")}</p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={relinkApply} onChange={(e) => setRelinkApply(e.target.checked)} />
            {t("bulk.relinkDialog.applyNow")}
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={relinking} onClick={() => setRelinkOpen(false)}>
              {t("bulk.cancel")}
            </Button>
            <Button disabled={relinking || dirtyCount > 0} onClick={() => void confirmRelink()}>
              {relinking && <Loader2 className="animate-spin" />} {t("bulk.relinkDialog.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PlanDialog
        open={planOpen}
        onOpenChange={setPlanOpen}
        targets={selectedEditable.filter((r) => r._id).map((r) => ({ id: r._id as string, label: r.sku || r.title || t("bulk.unnamed") }))}
      />

      <PushDialog
        open={pushOpen}
        onOpenChange={setPushOpen}
        targets={pushTargets}
        unsavedCount={selectedUnsaved.length}
        saving={saving}
        onSaveFirst={() => void saveAll()}
        onResult={onPushResult}
      />
    </div>
  );
}
