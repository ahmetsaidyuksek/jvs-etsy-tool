"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { deleteBulkListingsAction, getBulkLibraryTagsAction, saveBulkRowsAction, setBulkAdsAction } from "@/app/(dashboard)/bulk/actions";
import { relinkListingsAction } from "@/app/(dashboard)/listings/actions";
import {
  COLUMNS,
  COLUMN_KEYS,
  formatList,
  normSku,
  parseList,
  validateRows,
  type BulkRow,
  type ColumnKey,
} from "@/lib/bulk/columns";
import type { Option, TaxonomyOption } from "@/lib/etsy/options";
import { LISTING_ORIGIN_LABELS, type ListingOrigin, type LockGroup, type SyncStatus } from "@/lib/listing-types";
import { appendLibraryTags } from "@/lib/tags/library";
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

/** Kaynak filtresi: all = tumu */
export type BulkOrigin = ListingOrigin | "all";

export type BulkFilter = "all" | "unsynced" | "error";

/** Yayina hazirlik filtresi: errors = Sorunlular, warnings = Uyarili */
export type BulkReady = "all" | "errors" | "warnings";

export type BulkOptions = {
  shipping: Option[];
  returns: Option[];
  taxonomy: TaxonomyOption[];
  error: string | null;
};

const HIDDEN_STORAGE_KEY = "bulk-hidden-columns-v1";
const SAVE_CHUNK = 25;
const EXPORT_GET_LIMIT = 150;

const ORIGIN_ITEMS: { value: BulkOrigin; label: string }[] = [
  { value: "all", label: "Kaynak: Tümü" },
  { value: "app", label: `Kaynak: ${LISTING_ORIGIN_LABELS.app}` },
  { value: "imported", label: `Kaynak: ${LISTING_ORIGIN_LABELS.imported}` },
];

const READY_ITEMS: { value: BulkReady; label: string }[] = [
  { value: "all", label: "Hazırlık: Tümü" },
  { value: "errors", label: "Sorunlular" },
  { value: "warnings", label: "Uyarılı" },
];

const FILTER_ITEMS: { value: BulkFilter; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "unsynced", label: "Gönderilmemiş" },
  { value: "error", label: "Hatalı" },
];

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
  filter,
  origin,
  ready,
  options,
}: {
  initialRows: InitialRow[];
  filter: BulkFilter;
  origin: BulkOrigin;
  ready: BulkReady;
  options: BulkOptions;
}) {
  const router = useRouter();
  const gridRef = useRef<DataSheetGridRef>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [rows, setRows] = useState<GridRow[]>(() =>
    initialRows.map((r) => gridRowFromSaved(r.id, r.values, r.sync, r.syncError, r.locks, r.profileId, r.origin, r.readiness)),
  );
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [hidden, setHidden] = useState<Set<ColumnKey>>(loadHidden);
  const [filterValue, setFilterValue] = useState<BulkFilter>(filter);
  const [originValue, setOriginValue] = useState<BulkOrigin>(origin);
  const [readyValue, setReadyValue] = useState<BulkReady>(ready);
  const [gridHeight, setGridHeight] = useState(520);
  const [wide, setWide] = useState(true);

  const [importOpen, setImportOpen] = useState(false);
  const [editKind, setEditKind] = useState<BulkEditKind | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [deleteKeys, setDeleteKeys] = useState<string[] | null>(null);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [relinkOpen, setRelinkOpen] = useState(false);
  const [relinkApply, setRelinkApply] = useState(true);
  const [relinking, setRelinking] = useState(false);
  const [exporting, setExporting] = useState(false);

  const rowsRef = useRef(rows);
  useLayoutEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  // --- Turetilmis degerler ---
  const errors = useMemo<ErrorsByKey>(() => {
    const list = validateRows(rows);
    const map: ErrorsByKey = {};
    rows.forEach((r, i) => {
      if (Object.keys(list[i]).length > 0) map[r._key] = list[i];
    });
    return map;
  }, [rows]);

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
  }, []);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r._key));
  const selectAllHeader = (
    <div className="flex w-full items-center gap-2 text-xs">
      <span className="w-6 shrink-0" />
      <input
        type="checkbox"
        className="dsg-checkbox shrink-0"
        aria-label="Tümünü seç"
        checked={allSelected}
        onMouseDown={(e) => {
          e.stopPropagation();
          setSelected(allSelected ? new Set() : new Set(rowsRef.current.map((r) => r._key)));
        }}
        onChange={() => null}
      />
      <span className="truncate">Durum · SKU</span>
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
  };
  const columns = useMemo(
    () => buildColumns(colArgs),
    // selectAllHeader her render yeniden olusur; yalnizca ilgili durumlara bagli tutulur
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleKeys, errors, selected, toggleRow, taxonomyPaths, allSelected],
  );
  const gutter = useMemo(
    () => buildGutter({ ...colArgs, wide }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleKeys, errors, selected, toggleRow, taxonomyPaths, allSelected, wide],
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
    toast.success(`${selectedRows.length} satır çoğaltıldı (SKU'lar "-kopya" ile bitiyor; kaydetmeden önce düzenleyin).`);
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
      toast.success(`${targets.length} satır silindi (kayıtlı ilanlar Silinenler'e taşındı; 30 gün geri yüklenebilir).`);
      setDeleteKeys(null);
      setDeleteTyped("");
    } catch {
      toast.error("Silme işlemi başarısız oldu.");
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
          ? `${res.unlocked} ilanın kilidi kaldırıldı, ${res.applied.updated} ilan profilden güncellendi.`
          : `${res.unlocked} ilanın kilidi kaldırıldı.`,
      );
      setRelinkOpen(false);
      // Degerler sunucuda degisti; tablo temiz oldugu icin yeniden yuklenir
      window.location.reload();
    } catch {
      toast.error("Profile geri bağlanamadı.");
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
      toast.success(`İçe aktarıldı: ${added} yeni, ${updated} güncellenen satır. Kaydetmeyi unutmayın.`);
      if (skippedImported > 0) {
        toast.warning(`${skippedImported} satır atlandı: SKU'su mağazadan içe aktarılan (salt okunur) bir ilanla eşleşiyor.`);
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
    toast.success(`${targets.length} satırda Ads ${enabled ? "açıldı" : "kapatıldı"}. (Yalnızca yerel takip; Etsy'ye gönderilmez.)`);
  }

  /** "Etiket kutuphanesini uygula (ekle)": secili kayitli uygulama ilanlarinin bolum + profil etiketlerini 13'e kadar ekler (tabloda; kaydedilmez). */
  async function applyLibraryTags() {
    const ids = rowsRef.current.filter((r) => selected.has(r._key) && r._id && r._origin !== "imported").map((r) => r._id as string);
    if (ids.length === 0) {
      toast.info("Seçili kayıtlı uygulama ilanı yok (yeni/içe aktarılan satırlara uygulanmaz).");
      return;
    }
    const res = await getBulkLibraryTagsAction(ids);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    applyPatch((row) => {
      if (!row._id) return { skip: "Kaydedilmemiş satır (önce kaydedin)" };
      const lib = res.tags[row._id] ?? [];
      if (lib.length === 0) return { skip: "Bölüm/profil etiket kütüphanesi boş" };
      const r = appendLibraryTags(parseList(row.tags), lib);
      if (r.added.length === 0) return { skip: r.skippedForLimit > 0 ? "Etiket sınırı (13) dolu" : "Kütüphane etiketleri zaten ekli" };
      return { tags: formatList(r.tags) };
    });
  }

  function applyPatch(patch: PatchFn) {
    const keys = new Set(selected);
    const skipped: string[] = [];
    let changed = 0;
    const nextRows = rowsRef.current.map((r) => {
        if (!keys.has(r._key)) return r;
        if (r._origin === "imported") {
          skipped.push(`${r.sku || r.title || "(adsız)"}: mağazadan içe aktarıldı (salt okunur)`);
          return r;
        }
        const res = patch(r);
        if ("skip" in res) {
          skipped.push(`${r.sku || r.title || "(adsız)"}: ${res.skip}`);
          return r;
        }
        const merged = { ...r, ...res } as GridRow;
        if (sameValues(r, merged)) return r;
        changed++;
        return { ...merged, _status: r._status === "clean" ? ("modified" as const) : r._status, _saveError: null };
    });
    setRows(nextRows);
    if (skipped.length > 0) {
      toast.warning(`${changed} satır güncellendi, ${skipped.length} satır atlandı`, {
        description: skipped.slice(0, 5).join(" | ") + (skipped.length > 5 ? ` … +${skipped.length - 5}` : ""),
        duration: 10000,
      });
    } else {
      toast.success(`${changed} satır güncellendi (kaydedilmedi).`);
    }
  }

  // --- Kaydet ---
  const saveAll = useCallback(async (): Promise<boolean> => {
    const pending = rowsRef.current.filter((r) => r._status !== "clean" && r._origin !== "imported");
    if (pending.length === 0) {
      toast.info("Kaydedilecek değişiklik yok.");
      return true;
    }
    const list = validateRows(rowsRef.current);
    const invalidKeys = new Set(
      rowsRef.current.filter((_, i) => Object.keys(list[i]).length > 0).map((r) => r._key),
    );
    const valid = pending.filter((r) => !invalidKeys.has(r._key));
    const invalidCount = pending.length - valid.length;
    if (valid.length === 0) {
      toast.error(`${invalidCount} satırda hata var; önce kırmızı hücreleri düzeltin.`);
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
            return { ...r, _saveError: x.error ?? "Kaydedilemedi." };
          }),
        );
        for (const x of res.results) {
          if (x.ok) savedCount++;
          else failed++;
        }
      }
    } catch {
      toast.error("Kaydetme sırasında bağlantı hatası oluştu.");
      return false;
    } finally {
      setSaving(false);
    }

    if (failed === 0 && invalidCount === 0) toast.success(`${savedCount} satır kaydedildi.`);
    else
      toast.warning(`${savedCount} satır kaydedildi`, {
        description: `${failed} satır kaydedilemedi (Durum sütununda hata var), ${invalidCount} satır hatalı olduğu için atlandı.`,
        duration: 8000,
      });
    return failed === 0 && invalidCount === 0;
  }, []);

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
      toast.info("Kaydedilmemiş yeni satırlar dışa aktarmaya dahil edilmez.");
    }
    if (selectedRows.length > 0 && savedIds.length === 0) return;
    setExporting(true);
    try {
      const useGet = savedIds.length <= EXPORT_GET_LIMIT;
      const res = useGet
        ? await fetch(`/api/bulk/export${savedIds.length ? `?ids=${encodeURIComponent(savedIds.join(","))}` : ""}`)
        : await fetch("/api/bulk/export", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: savedIds }),
          });
      if (!res.ok) throw new Error("export");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `etsy-listings-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      toast.error("Excel dosyası oluşturulamadı.");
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
            : { ...r, _sync: "error" as const, _syncError: outcome.error ?? "Gönderilemedi" }
          : r,
      ),
    );
  }, []);

  function navigate(nextFilter: BulkFilter, nextOrigin: BulkOrigin, nextReady: BulkReady = readyValue) {
    if (nextFilter === filterValue && nextOrigin === originValue && nextReady === readyValue) return;
    if (dirtyCount > 0 && !window.confirm("Kaydedilmemiş değişiklikler var; filtre değişirse kaybolacak. Devam edilsin mi?")) {
      return;
    }
    setFilterValue(nextFilter);
    setOriginValue(nextOrigin);
    setReadyValue(nextReady);
    const params = new URLSearchParams();
    if (nextFilter !== "all") params.set("filter", nextFilter);
    if (nextOrigin !== "all") params.set("origin", nextOrigin);
    if (nextReady !== "all") params.set("ready", nextReady);
    const qs = params.toString();
    router.replace(qs ? `/bulk?${qs}` : "/bulk");
  }
  const changeFilter = (next: BulkFilter) => navigate(next, originValue);

  const pickerRow = pickerFor ? rows.find((r) => r._key === pickerFor) : undefined;
  const deleteRows = deleteKeys ? rows.filter((r) => deleteKeys.includes(r._key)) : [];
  const deleteSavedCount = deleteRows.filter((r) => r._id).length;
  const deleteImportedCount = deleteRows.filter((r) => r._origin === "imported").length;

  const selCount = selectedRows.length;
  const noSel = selCount === 0;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Arac cubugu */}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filterValue}
          onValueChange={(v) => v && changeFilter(v as BulkFilter)}
          items={FILTER_ITEMS}
        >
          <SelectTrigger aria-label="Liste filtresi" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {FILTER_ITEMS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={originValue}
          onValueChange={(v) => v && navigate(filterValue, v as BulkOrigin, readyValue)}
          items={ORIGIN_ITEMS}
        >
          <SelectTrigger aria-label="Kaynak filtresi" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {ORIGIN_ITEMS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={readyValue}
          onValueChange={(v) => v && navigate(filterValue, originValue, v as BulkReady)}
          items={READY_ITEMS}
        >
          <SelectTrigger aria-label="Yayına hazırlık filtresi" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {READY_ITEMS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <Upload /> Dosya İçe Aktar
        </Button>
        <Button variant="outline" onClick={addRow}>
          <Plus /> Satır ekle
        </Button>
        <Button variant="outline" onClick={duplicateSelected} disabled={noSel}>
          <Copy /> Seçilenleri çoğalt
        </Button>
        <Button
          variant="outline"
          onClick={requestDelete}
          disabled={noSel}
          title="İçe aktarılan ilanlar yalnızca uygulamadan kaldırılır; Etsy'deki ilana dokunulmaz"
        >
          <Trash2 /> Seçilenleri sil
        </Button>
        <Button
          variant="outline"
          onClick={() => setRelinkOpen(true)}
          disabled={lockedSelected.length === 0}
          title="Elle düzenlenip kilitlenen fiyat/görsel gruplarını yeniden profile bağlar"
        >
          <Link2 /> Profile geri bağla{lockedSelected.length > 0 ? ` (${lockedSelected.length})` : ""}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" disabled={noSel} />}>
            <PencilRuler /> Toplu Değişiklik <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{selCount} satır seçili</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setEditKind("price")}>Fiyat…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("quantity")}>Adet…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("tags")}>Etiketler…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void applyLibraryTags()}>Etiket kütüphanesini uygula (ekle)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("category")}>Kategori…</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditKind("state")}>Durum (taslak/aktif)…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("who_made")}>Kim yaptı…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("when_made")}>Ne zaman yapıldı…</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditKind("shipping")}>Kargo profili…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditKind("return")}>İade politikası…</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void setSelectedAds(true)}>Ads aç (yerel takip)</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void setSelectedAds(false)}>Ads kapat</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <Columns3 /> Sütunlar <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-96 w-60 overflow-y-auto">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Görünen sütunlar</DropdownMenuLabel>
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
                {c.label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setHidden(defaultHidden())}>Varsayılana dön</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void exportExcel()} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />} Excel&apos;e Aktar
          </Button>
          <Button
            variant="outline"
            onClick={() => setPlanOpen(true)}
            disabled={selectedEditable.filter((r) => r._id).length === 0 || dirtyCount > 0}
            title="Etsy'ye hiçbir şey göndermeden, gidecek istekleri gösterir (kaydedilmiş ilanlar)"
          >
            <Search /> Deneme: Etsy&apos;ye ne gidecek?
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
                  : "İçe aktarılan (salt okunur) ilanlar Etsy'ye gönderilmez"
            }
          >
            <Send /> Seçilenleri Etsy&apos;ye Gönder
          </Button>
          <Button onClick={() => void saveAll()} disabled={dirtyCount === 0 || saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />} Kaydet ({dirtyCount})
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="tabular-nums">{rows.length} satır</span>
        <span className="tabular-nums">{selCount} seçili</span>
        {importedTotal > 0 && (
          <span
            className="inline-flex items-center gap-1 tabular-nums"
            title="Mağazadan içe aktarılan ilanlar salt okunurdur: kaydedilmez, toplu değişiklik ve Etsy gönderimi dışında tutulur (yalnızca dışa aktarılabilir)"
          >
            <Lock className="size-3.5" /> {importedTotal} içe aktarıldı (salt okunur)
          </span>
        )}
        {lockedTotal > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums text-amber-700 dark:text-amber-400" title="Elle düzenlendiği için profil değişikliklerinden korunan ilanlar">
            <Lock className="size-3.5" /> {lockedTotal} kilitli
          </span>
        )}
        <span
          className={cn("tabular-nums", errorRowCount > 0 && "font-medium text-destructive")}
          title="Kırmızı hücrelerin üzerine gelince hata açıklaması görünür"
        >
          {errorRowCount > 0 ? `${errorRowCount} hatalı satır · ${errorCellCount} hatalı hücre` : "Hata yok"}
        </span>
        {options.error && (
          <span className="text-amber-700 dark:text-amber-400" title={options.error}>
            Etsy seçenekleri alınamadı (kategori adları gösterilemez)
          </span>
        )}
        <span className="hidden md:inline">Excel&apos;den kopyalayıp bir hücreye yapıştırabilirsiniz · Ctrl+S kaydeder</span>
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
          <div className="pointer-events-none absolute inset-x-0 top-16 text-center text-sm text-muted-foreground">
            Satır yok. &quot;Satır ekle&quot; ile başlayın, Excel&apos;den yapıştırın veya &quot;Dosya İçe Aktar&quot; kullanın.
          </div>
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

      <Dialog open={deleteKeys !== null} onOpenChange={(o) => !o && !deleting && setDeleteKeys(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deleteRows.length} satır {deleteImportedCount > 0 ? "kaldırılsın mı?" : "silinsin mi?"}
            </DialogTitle>
            <DialogDescription>
              {deleteImportedCount > 0
                ? `${deleteImportedCount} içe aktarılmış ilan yalnızca bu uygulamadaki kayıttan kaldırılır; Etsy mağazanızdaki ilanlara HİÇBİR ŞEY olmaz. `
                : ""}
              {deleteSavedCount > 0
                ? `${deleteSavedCount} kayıtlı ilan veritabanından kalıcı olarak silinir (Etsy'deki ilanlara dokunulmaz). `
                : ""}
              {deleteRows.length - deleteSavedCount > 0
                ? `${deleteRows.length - deleteSavedCount} kaydedilmemiş satır tablodan kaldırılır. `
                : ""}
              Kayıtlı ilanlar Silinenler&apos;e taşınır; 30 gün içinde geri yüklenebilir.
            </DialogDescription>
          </DialogHeader>
          {deleteSavedCount >= BIG_DELETE_ITEM_THRESHOLD && (
            <div className="space-y-1.5">
              <label htmlFor="bulk-delete-confirm" className="block text-sm">
                {deleteSavedCount} kayıtlı ilan siliniyor. Onaylamak için <span className="rounded bg-muted px-1 font-mono font-semibold">{CONFIRM_WORD}</span> yazın:
              </label>
              <Input id="bulk-delete-confirm" value={deleteTyped} onChange={(e) => setDeleteTyped(e.target.value)} autoComplete="off" disabled={deleting} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteKeys(null)}>
              Vazgeç
            </Button>
            <Button variant="destructive" disabled={deleting || (deleteSavedCount >= BIG_DELETE_ITEM_THRESHOLD && deleteTyped.trim().toUpperCase().replace("İ", "I") !== CONFIRM_WORD)} onClick={() => void confirmDelete()}>
              {deleting && <Loader2 className="animate-spin" />} Sil
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={relinkOpen} onOpenChange={(o) => !o && !relinking && setRelinkOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{lockedSelected.length} ilan profile geri bağlansın mı?</DialogTitle>
            <DialogDescription>
              Elle düzenlenen fiyat/görsel grupları kilitlidir; profildeki değişiklikler bu ilanlara yansımaz. Kilit kaldırılınca
              bu gruplar yeniden profili izler.
            </DialogDescription>
          </DialogHeader>
          {dirtyCount > 0 && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm">
              Kaydedilmemiş değişiklikler var; önce Kaydet&apos;e basın.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={relinkApply} onChange={(e) => setRelinkApply(e.target.checked)} />
            Profilin güncel fiyat ve görsellerini şimdi uygula
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={relinking} onClick={() => setRelinkOpen(false)}>
              Vazgeç
            </Button>
            <Button disabled={relinking || dirtyCount > 0} onClick={() => void confirmRelink()}>
              {relinking && <Loader2 className="animate-spin" />} Geri bağla
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PlanDialog
        open={planOpen}
        onOpenChange={setPlanOpen}
        targets={selectedEditable.filter((r) => r._id).map((r) => ({ id: r._id as string, label: r.sku || r.title || "(adsız)" }))}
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
