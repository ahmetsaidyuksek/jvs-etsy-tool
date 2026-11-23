"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CellProps, Column } from "react-datasheet-grid";
import { Lock, Pencil, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { readinessTitle } from "@/components/readiness/readiness-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  COLUMNS,
  COLUMN_BY_KEY,
  errorSummary,
  parseBool,
  type ColumnKey,
  type ColumnSpec,
} from "@/lib/bulk/columns";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import { SKU_MAX, TITLE_MAX, VARIATION_VALUE_MAX } from "@/lib/etsy/limits";
import { cn } from "@/lib/utils";
import type { ErrorsByKey, GridRow } from "./types";

type CellData = {
  key: ColumnKey;
  errors: ErrorsByKey;
  taxonomyPaths?: Map<number, string>;
  openTaxonomy?: (rowKey: string) => void;
  selected?: ReadonlySet<string>;
  toggleRow?: (rowKey: string) => void;
  showSku?: boolean;
};

type Props = CellProps<GridRow, CellData>;

function setCell(row: GridRow, key: ColumnKey, value: string): GridRow {
  return { ...row, [key]: value };
}

// --- Metin / sayi / liste / url ----------------------------------------------------

/** Metin hucreleri icin Etsy karakter sinirlari (canli sayac + maxLength). */
const TEXT_LIMITS: Partial<Record<ColumnKey, number>> = {
  sku: SKU_MAX,
  title: TITLE_MAX,
  variation_1_name: VARIATION_VALUE_MAX,
  variation_2_name: VARIATION_VALUE_MAX,
  variation_3_name: VARIATION_VALUE_MAX,
};

function TextCell({ rowData, setRowData, focus, active, columnData }: Props) {
  const t = useT();
  const { key, errors } = columnData;
  const spec = COLUMN_BY_KEY[key];
  const value = rowData[key];
  const ref = useRef<HTMLInputElement>(null);
  const error = errors[rowData._key]?.[key];
  const limit = TEXT_LIMITS[key];

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (focus) {
      el.value = value;
      el.focus();
      el.select();
    } else {
      el.blur();
    }
    // yalnizca odak degisince calisir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  useEffect(() => {
    if (!focus && ref.current) ref.current.value = value;
  }, [focus, value]);

  return (
    <div className="flex h-full min-w-0 flex-1 items-center" title={error}>
      <input
        ref={ref}
        defaultValue={value}
        tabIndex={-1}
        maxLength={limit}
        className={cn("dsg-input", spec.type === "number" && "dsg-input-align-right")}
        placeholder={active && spec.required ? t("bulk.cell.required") : undefined}
        style={{ pointerEvents: focus ? "auto" : "none" }}
        onChange={(e) => setRowData(setCell(rowData, key, e.target.value))}
      />
      {limit != null && (focus || value.length > limit) && (
        <span
          className={cn("pointer-events-none shrink-0 px-1 text-[10px] tabular-nums", value.length > limit ? "text-destructive" : "text-muted-foreground")}
        >
          {value.length}/{limit}
        </span>
      )}
    </div>
  );
}

// --- Secim listesi (enum / bool) ---------------------------------------------------

function EnumCell({ rowData, setRowData, focus, stopEditing, columnData }: Props) {
  const { key, errors } = columnData;
  const spec = COLUMN_BY_KEY[key];
  const value = rowData[key];
  const ref = useRef<HTMLSelectElement>(null);
  const error = errors[rowData._key]?.[key];
  const options = spec.options ?? [];
  const known = options.some((o) => o.value === value);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (focus) {
      el.focus();
      try {
        el.showPicker?.();
      } catch {
        // showPicker bazi durumlarda kullanici etkilesimi gerektirir
      }
    } else {
      el.blur();
    }
  }, [focus]);

  return (
    <div className="flex h-full min-w-0 flex-1 items-center" title={error}>
      <select
        ref={ref}
        value={value}
        tabIndex={-1}
        className="dsg-input"
        style={{ pointerEvents: focus ? "auto" : "none", appearance: focus ? "auto" : "none" }}
        onChange={(e) => {
          setRowData(setCell(rowData, key, e.target.value));
          stopEditing({ nextRow: false });
        }}
      >
        <option value="">—</option>
        {!known && value && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.value} · {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// --- Aciklama (buyuk editor) -------------------------------------------------------

function DescriptionCell({ rowData, setRowData, focus, stopEditing, columnData }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const error = columnData.errors[rowData._key]?.description;
  const value = rowData.description;

  // Odak kazanildiginda editoru ac (render sirasinda durum ayarlama)
  const [prevFocus, setPrevFocus] = useState(false);
  if (focus !== prevFocus) {
    setPrevFocus(focus);
    if (focus) {
      setDraft(value);
      setOpen(true);
    }
  }

  function close(save: boolean) {
    if (save) setRowData(setCell(rowData, "description", draft));
    setOpen(false);
    stopEditing({ nextRow: false });
  }

  return (
    <div className="flex h-full min-w-0 flex-1 items-center gap-1 px-2.5" title={error ?? value}>
      <span className="min-w-0 flex-1 truncate">{value.replace(/\s+/g, " ")}</span>
      <Pencil className="size-3 shrink-0 text-muted-foreground" />
      {open && (
        <Dialog open onOpenChange={(o) => !o && close(false)}>
          <DialogContent
            className="sm:max-w-2xl"
            ref={(el: HTMLDivElement | null) => {
              // Dialog icindeki tuslar tablonun (document) klavye kisayollarina ulasmasin
              if (!el) return;
              el.onkeydown = (e) => {
                if (e.key !== "Escape") e.stopPropagation();
              };
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("bulk.cell.description")}</DialogTitle>
              <DialogDescription>
                {rowData.sku ? `SKU: ${rowData.sku} · ` : ""}
                {t("bulk.cell.chars", { count: draft.length, max: 13000 })}
              </DialogDescription>
            </DialogHeader>
            <Textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="min-h-72 font-mono text-sm"
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => close(false)}>
                {t("bulk.cancel")}
              </Button>
              <Button onClick={() => close(true)}>{t("bulk.cell.apply")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// --- Kategori (taxonomy_id) --------------------------------------------------------

function TaxonomyCell({ rowData, setRowData, focus, columnData }: Props) {
  const t = useT();
  const { errors, taxonomyPaths, openTaxonomy } = columnData;
  const value = rowData.taxonomy_id;
  const error = errors[rowData._key]?.taxonomy_id;
  const id = Number(value);
  const path = Number.isInteger(id) ? taxonomyPaths?.get(id) : undefined;
  const ref = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (focus && ref.current) {
      ref.current.focus();
      ref.current.select();
    }
  }, [focus]);

  return (
    <div className="flex h-full min-w-0 flex-1 items-center" title={error ?? path}>
      {focus ? (
        <input
          ref={ref}
          defaultValue={value}
          tabIndex={-1}
          className="dsg-input"
          onChange={(e) => setRowData(setCell(rowData, "taxonomy_id", e.target.value))}
        />
      ) : (
        <span className="min-w-0 flex-1 truncate px-2.5">
          {value}
          {path && <span className="text-muted-foreground"> · {path}</span>}
        </span>
      )}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("bulk.cell.pickCategory")}
        className="mr-1 flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => openTaxonomy?.(rowData._key)}
      >
        <Search className="size-3.5" />
      </button>
    </div>
  );
}

// --- Secim kutusu ve durum (salt okunur) -------------------------------------------

function SelectCell({ rowData, columnData }: Props) {
  const t = useT();
  const { selected, toggleRow } = columnData;
  return (
    <input
      type="checkbox"
      className="dsg-checkbox shrink-0"
      aria-label={t("bulk.cell.selectRow")}
      tabIndex={-1}
      checked={selected?.has(rowData._key) ?? false}
      onMouseDown={(e) => {
        e.stopPropagation();
        toggleRow?.(rowData._key);
      }}
      onChange={() => null}
    />
  );
}

const STATUS_CLASSES = {
  new: "border-transparent bg-sky-500/15 text-sky-700 dark:text-sky-400",
  modified: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400",
  error: "border-transparent bg-destructive/15 text-destructive",
  synced: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  dirty: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400",
  local: "border-transparent bg-muted text-muted-foreground",
} as const;

function StatusCell({ rowData, columnData }: Props) {
  const t = useT();
  const rowErrors = columnData.errors[rowData._key] ?? {};
  const invalid = Object.keys(rowErrors).length;
  let cls: string;
  let label: string;
  let title: string | undefined;
  if (rowData._saveError) {
    cls = STATUS_CLASSES.error;
    label = t("bulk.status.saveError");
    title = rowData._saveError;
  } else if (rowData._status === "new") {
    cls = STATUS_CLASSES.new;
    label = t("bulk.status.new");
  } else if (rowData._status === "modified") {
    cls = STATUS_CLASSES.modified;
    label = t("bulk.status.modified");
  } else {
    const s = rowData._sync ?? "local";
    cls = STATUS_CLASSES[s];
    label = t(`listings.sync.${s}`);
    if (s === "error" && rowData._syncError) title = rowData._syncError;
  }
  if (invalid > 0) title = `${title ? `${title}\n\n` : ""}${t("bulk.status.invalidFields")}\n${errorSummary(rowErrors)}`;
  return (
    <div className="flex shrink-0 items-center gap-1" title={title}>
      <Badge variant="outline" className={cn("h-5 px-1.5 text-[0.7rem]", cls)}>
        {label}
      </Badge>
      {invalid > 0 && (
        <span className="flex size-4 items-center justify-center rounded-full bg-destructive text-[0.65rem] font-bold text-white">
          {invalid}
        </span>
      )}
    </div>
  );
}

/** Elle duzenlenen (profil degisikliklerinden korunan) gruplar icin kilit simgesi; iceri aktarilan satirlarda "Içe aktarıldı" rozeti. */
function LockCell({ rowData }: Props) {
  const t = useT();
  if (rowData._origin === "imported") {
    const title = t("bulk.lock.importedTitle");
    return (
      <Badge variant="outline" className="h-5 shrink-0 gap-1 px-1.5 text-[0.7rem]" title={title} aria-label={title}>
        <Lock className="size-3" /> {t("listings.origin.imported")}
      </Badge>
    );
  }
  if (rowData._locks.length === 0) return <span className="w-3.5 shrink-0" />;
  const title = [
    ...rowData._locks.map((g) => t(`bulk.lock.${g}`)),
    t("bulk.lock.hint"),
  ].join("\n");
  return (
    <span className="flex shrink-0 items-center text-amber-600 dark:text-amber-400" title={title} aria-label={title}>
      <Lock className="size-3.5" />
    </span>
  );
}

/** "Yayina hazirlik" rozeti (kayitli hal): Hazir / N sorun; ayrintilar title'da. */
function ReadyCell({ rowData }: Props) {
  const t = useT();
  const r = rowData._ready;
  if (!r || !r.applicable) return null;
  const title = readinessTitle(r, t);
  if (r.errors > 0) {
    return (
      <Badge variant="outline" className="h-5 shrink-0 border-transparent bg-destructive/15 px-1.5 text-[0.7rem] text-destructive" title={title}>
        {t("listings.readiness.issues", { count: r.errors })}
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5 shrink-0 border-transparent px-1.5 text-[0.7rem]",
        r.warnings > 0 ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
      )}
      title={title || t("listings.readiness.readyTitle")}
    >
      {r.warnings > 0 ? t("listings.readiness.readyShort", { count: r.warnings }) : t("listings.readiness.ready")}
    </Badge>
  );
}

// Sola yapisik "gutter": satir no, secim kutusu, durum ve SKU (react-datasheet-grid yalnizca bu sutunu dondurur)
function GutterCell(props: Props) {
  const { rowData, rowIndex, columnData } = props;
  return (
    <div className="flex w-full min-w-0 items-center gap-2 text-foreground">
      <span className="w-6 shrink-0 text-right text-[0.7rem] tabular-nums text-muted-foreground">{rowIndex + 1}</span>
      <SelectCell {...props} />
      <StatusCell {...props} />
      <LockCell {...props} />
      <ReadyCell {...props} />
      {columnData.showSku && (
        <span className="min-w-0 flex-1 truncate text-left text-xs font-medium" title={rowData.sku}>
          {rowData.sku}
        </span>
      )}
    </div>
  );
}

// --- Yapistirma yardimcilari -------------------------------------------------------

function normalizeEnumPaste(spec: ColumnSpec, raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  const lower = v.toLowerCase();
  const hit = spec.options?.find(
    (o) => o.value.toLowerCase() === lower || o.label.toLowerCase() === lower,
  );
  return hit ? hit.value : v;
}

// --- Kolon olusturucu --------------------------------------------------------------

export type BuildColumnsArgs = {
  visibleKeys: ColumnKey[];
  errors: ErrorsByKey;
  selected: ReadonlySet<string>;
  toggleRow: (rowKey: string) => void;
  selectAllHeader: React.ReactNode;
  taxonomyPaths: Map<number, string>;
  openTaxonomy: (rowKey: string) => void;
  t: TFunction;
};

function header(spec: ColumnSpec, t: TFunction) {
  const label = t(`bulk.columns.${spec.key as ColumnKey}`);
  return (
    <span className="truncate" title={label}>
      {label}
      {spec.required && <span className="text-destructive"> *</span>}
    </span>
  );
}

function dataColumn(spec: ColumnSpec, args: BuildColumnsArgs): Column<GridRow, CellData> {
  const key = spec.key as ColumnKey;
  const component =
    spec.key === "description"
      ? DescriptionCell
      : spec.key === "taxonomy_id"
        ? TaxonomyCell
        : spec.type === "enum" || spec.type === "bool"
          ? EnumCell
          : TextCell;
  return {
    id: spec.key,
    title: header(spec, args.t),
    basis: spec.width,
    grow: 0,
    shrink: 0,
    minWidth: spec.width,
    component: component as Column<GridRow, CellData>["component"],
    columnData: {
      key,
      errors: args.errors,
      taxonomyPaths: args.taxonomyPaths,
      openTaxonomy: args.openTaxonomy,
    },
    keepFocus: spec.key === "description",
    // Magazadan iceri aktarilan ilanlar salt okunur: hucreler duzenlenemez, yapistirma/silme uygulanmaz.
    // (Ads yalnizca yerel takip alanidir; iceri aktarilan ilanda da duzenlenebilir.)
    disabled: ({ rowData }) => rowData._origin === "imported" && key !== "ads",
    cellClassName: ({ rowData }) =>
      args.errors[rowData._key]?.[key] ? "bulk-cell-error" : undefined,
    copyValue: ({ rowData }) => rowData[key],
    deleteValue: ({ rowData }) => setCell(rowData, key, ""),
    pasteValue: ({ rowData, value }) => {
      let v = value;
      if (spec.type === "enum") v = normalizeEnumPaste(spec, value);
      else if (spec.type === "bool") {
        const b = parseBool(value);
        v = b === undefined ? "" : b === null ? value.trim() : b ? "TRUE" : "FALSE";
      } else if (spec.type !== "longtext") v = value.replace(/[\r\n]+/g, " ").trim();
      return setCell(rowData, key, v);
    },
    isCellEmpty: ({ rowData }) => !rowData[key],
  };
}

export function buildColumns(args: BuildColumnsArgs): Column<GridRow, CellData>[] {
  const spec = new Map(COLUMNS.map((c) => [c.key as string, c as ColumnSpec]));
  return args.visibleKeys.map((k) => dataColumn(spec.get(k)!, args));
}

export function buildGutter(args: BuildColumnsArgs & { wide: boolean }) {
  return {
    title: args.selectAllHeader,
    basis: args.wide ? 370 : 230,
    minWidth: args.wide ? 370 : 230,
    component: GutterCell as unknown as (p: CellProps<GridRow, CellData>) => React.JSX.Element,
    columnData: {
      key: "sku" as ColumnKey,
      errors: args.errors,
      selected: args.selected,
      toggleRow: args.toggleRow,
      showSku: args.wide,
    },
  };
}
