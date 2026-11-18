"use client";

// Birlesik fiyat tablosu: satirlar = bedenler (model grubu baslik satirlari altinda), sutunlar = renkler.
// Her hucre = ac/kapat kutusu + fiyat (ya da maliyet) kutusu. Baslik kutulari satir/grup/sutun/tumu icin yazar.
// Saf sunum: veri yukari tasinir (props girer, callback cikar); sunucu cagrisi yoktur.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { usd } from "@/components/profiles/money";
import type { PriceVaryOn } from "@/lib/listing-types";
import { cn } from "@/lib/utils";
import {
  EMPTY_CELL,
  EMPTY_FIELD,
  cellKeysFor,
  nextEnabled,
  readOnlyHint,
  toggleStates,
  utCellKey,
  type EditableFlags,
  type HeaderTarget,
  type ToggleTarget,
  type TriState,
  type UTCell,
  type UTColumn,
  type UTField,
  type UTGroup,
  type UTHeaderField,
} from "./unified-price-model";
import { CellView, PriceField, ToggleBox, type ProfitFn } from "./unified-price-parts";

export type UnifiedPriceTableProps = {
  mode: PriceVaryOn;
  /** Eksen adlari (ornek "Beden", "Renk") */
  rowLabel: string;
  colLabel: string;
  groups: UTGroup[];
  columns: UTColumn[];
  /** Anahtar: `${satirKey}|${sutunKey}` */
  cells: Record<string, UTCell>;
  allField: UTHeaderField;
  /** Anahtarlar: grup key / satir key / sutun key */
  groupFields: Record<string, UTHeaderField>;
  rowFields: Record<string, UTHeaderField>;
  colFields: Record<string, UTHeaderField>;
  /** Hangi girdiler duzenlenebilir (kipe gore; editableFlagsFor ile uretilir, adaptor daraltabilir) */
  editable: EditableFlags;
  /** Ac/kapat kutulari gosterilsin mi (iki eksen de varsa) */
  canToggle: boolean;
  /** Maliyet gorunumu (Fiyat / Maliyet anahtari) var mi */
  supportsCost: boolean;
  /** Net kar hesabi (hucre ipucu + ozet); yoksa gosterilmez */
  profit?: ProfitFn;
  /** Tablonun ustunde gosterilen aciklama */
  description?: ReactNode;
  onHeaderEdit: (target: HeaderTarget, field: UTField, value: string) => void;
  onCellEdit: (rowKey: string, colKey: string, field: UTField, value: string) => void;
  /** Ac/kapat: etkilenen hucre anahtarlari + yeni etkin durumu */
  onToggle: (cellKeys: string[], enabled: boolean) => void;
};

const NO_COMBOS_MESSAGE = "En az bir beden/renk kombinasyonu etkin olmalı";
const HEAD_W = "w-44 min-w-44 sm:w-56 sm:min-w-56";

export function UnifiedPriceTable(props: UnifiedPriceTableProps) {
  const { mode, groups, columns, cells, editable, canToggle, supportsCost, profit } = props;
  const [view, setView] = useState<UTField>("price");
  const field: UTField = supportsCost ? view : "price";

  // Kararli geri cagrilar: hucreler memolanir; ust bilesen her cizimde yeni fonksiyon verse de hucreler yeniden cizilmez.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  const onCellEdit = useCallback((r: string, c: string, f: UTField, v: string) => latest.current.onCellEdit(r, c, f, v), []);
  const onToggleTarget = useCallback((target: ToggleTarget, state: TriState) => {
    const l = latest.current;
    l.onToggle(cellKeysFor(l.groups, l.columns, target), nextEnabled(state));
  }, []);

  const states = useMemo(() => toggleStates(groups, columns, cells), [groups, columns, cells]);
  const rowIndex = useMemo(() => {
    const m = new Map<string, number>();
    let i = 0;
    for (const g of groups) for (const r of g.rows) m.set(r.key, i++);
    return m;
  }, [groups]);

  const summary = useMemo(() => {
    if (!profit) return null;
    let min = Infinity;
    let max = -Infinity;
    let minMargin = Infinity;
    let counted = 0;
    let missing = 0;
    for (const cell of Object.values(cells)) {
      if (cell.off) continue;
      if (cell.priceCents == null || cell.priceCents <= 0 || cell.costCents == null) {
        missing++;
        continue;
      }
      const p = profit(cell.priceCents, cell.costCents);
      if (!p) {
        missing++;
        continue;
      }
      counted++;
      min = Math.min(min, p.profitCents);
      max = Math.max(max, p.profitCents);
      minMargin = Math.min(minMargin, p.marginPct);
    }
    return { counted, missing, min, max, minMargin };
  }, [cells, profit]);

  const hint = readOnlyHint(mode);
  const label = field === "price" ? "fiyat" : "maliyet";
  const noneEnabled = canToggle && states.enabled === 0;

  if (groups.length === 0 || columns.length === 0) {
    return <p className="text-sm text-muted-foreground">Fiyat tablosu için en az bir beden veya renk ekleyin.</p>;
  }

  const headerField = (f: UTHeaderField | undefined, tag: string, edit: boolean, target: HeaderTarget, className?: string) => {
    if (!edit) return null;
    const v = f ?? EMPTY_FIELD;
    return (
      <PriceField
        field={field}
        label={tag}
        className={cn("h-6 w-[4.5rem] shrink-0", className)}
        value={field === "price" ? v.price : v.cost}
        placeholder={field === "price" ? v.pricePh : v.costPh}
        onCommit={(val) => props.onHeaderEdit(target, field, val)}
      />
    );
  };
  const allKeys = () => cellKeysFor(groups, columns, { kind: "all" });

  return (
    <div className="min-w-0 space-y-3" data-testid="unified-price-table">
      <div className="flex flex-wrap items-center gap-2">
        {canToggle && (
          <>
            <p
              className={cn(
                "rounded-lg border px-3 py-1.5 text-sm tabular-nums",
                noneEnabled ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40",
              )}
              role={noneEnabled ? "alert" : undefined}
              data-testid="enabled-counter"
            >
              <strong>{states.enabled}</strong> etkin / {states.total} kombinasyon
              {noneEnabled && ` — ${NO_COMBOS_MESSAGE}`}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => props.onToggle(allKeys(), true)}>
              Tümünü aç
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => props.onToggle(allKeys(), false)}>
              Tümünü kapat
            </Button>
          </>
        )}
        {supportsCost && (
          <div className="ml-auto inline-flex rounded-lg border p-0.5" role="group" aria-label="Görünüm">
            {(["price", "cost"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={view === f}
                onClick={() => setView(f)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm transition-colors",
                  view === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {f === "price" ? "Fiyat" : "Maliyet"}
              </button>
            ))}
          </div>
        )}
      </div>
      {props.description && <div className="text-xs text-muted-foreground">{props.description}</div>}

      <div data-ut-scroll className="max-h-[70vh] max-w-full overflow-auto rounded-xl border">
        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20 bg-background">
            <tr>
              <th className={cn("sticky left-0 z-30 border-b border-r bg-background p-1.5 text-left align-top font-medium", HEAD_W)}>
                <div className="space-y-1">
                  <div className="truncate text-muted-foreground">
                    {props.rowLabel} \ {props.colLabel}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canToggle && <ToggleBox kind="all" state={states.all} label="Tüm kombinasyonlar" onToggle={onToggleTarget} tabbable />}
                    <span className="min-w-0 flex-1 font-semibold">Tümü</span>
                    {headerField(props.allField, `Tümü ${label}`, editable.all, { kind: "all" })}
                  </div>
                </div>
              </th>
              {columns.map((c) => (
                <th key={c.key} className="min-w-24 border-b border-r bg-background p-1 align-top font-medium">
                  <div className="flex w-24 flex-col items-center gap-1">
                    <div className="flex max-w-full items-center gap-1">
                      {canToggle && (
                        <ToggleBox kind="col" a={c.key} state={states.col[c.key] ?? "on"} label={`${c.label} sütunu`} onToggle={onToggleTarget} tabbable />
                      )}
                      <span className="truncate" title={c.label}>
                        {c.label}
                      </span>
                    </div>
                    {headerField(props.colFields[c.key], `${c.label} sütun ${label}`, editable.col, { kind: "col", key: c.key })}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.key}>
                {g.label != null && (
                  <tr>
                    <th scope="row" className={cn("sticky left-0 z-10 border-b border-r bg-muted p-1.5 text-left font-semibold", HEAD_W)}>
                      <div className="flex items-center gap-1.5">
                        {canToggle && (
                          <ToggleBox kind="group" a={g.key} state={states.group[g.key] ?? "on"} label={`${g.label} grubu`} onToggle={onToggleTarget} tabbable />
                        )}
                        <span className="min-w-0 flex-1 truncate" title={g.label}>
                          {g.label}
                        </span>
                        {headerField(props.groupFields[g.key], `${g.label} grup ${label}`, editable.group, {
                          kind: "group",
                          key: g.key,
                          rowKeys: g.rows.map((r) => r.key),
                        })}
                      </div>
                    </th>
                    {columns.map((c) => (
                      <td key={c.key} className="border-b border-r bg-muted/60 p-0.5 text-center">
                        {canToggle && (
                          <ToggleBox
                            kind="groupCol"
                            a={g.key}
                            b={c.key}
                            state={states.groupCol[`${g.key}|${c.key}`] ?? "on"}
                            label={`${g.label} × ${c.label}`}
                            onToggle={onToggleTarget}
                            className="mx-auto"
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                )}
                {g.rows.map((r) => {
                  const ri = rowIndex.get(r.key) ?? 0;
                  return (
                    <tr key={r.key}>
                      <th
                        scope="row"
                        className={cn(
                          "sticky left-0 z-10 border-b border-r bg-background p-1.5 text-left font-medium",
                          HEAD_W,
                          g.label != null && "pl-4",
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          {canToggle && (
                            <ToggleBox kind="row" a={r.key} state={states.row[r.key] ?? "on"} label={`${r.title} satırı`} onToggle={onToggleTarget} tabbable />
                          )}
                          <span className="min-w-0 flex-1 truncate" title={r.title}>
                            {r.label}
                          </span>
                          {headerField(props.rowFields[r.key], `${r.title} satır ${label}`, editable.row, { kind: "row", key: r.key })}
                        </div>
                      </th>
                      {columns.map((c, ci) => {
                        const cell = cells[utCellKey(r.key, c.key)] ?? EMPTY_CELL;
                        return (
                          <CellView
                            key={c.key}
                            rowKey={r.key}
                            colKey={c.key}
                            r={ri}
                            c={ci}
                            field={field}
                            value={field === "price" ? cell.price : cell.cost}
                            placeholder={field === "price" ? cell.pricePh : cell.costPh}
                            readOnly={!editable.cell}
                            hint={hint}
                            off={cell.off}
                            effPrice={cell.priceCents}
                            effCost={cell.costCents}
                            canToggle={canToggle}
                            label={`${r.title} / ${c.label}`}
                            profit={profit}
                            onEdit={onCellEdit}
                            onToggle={onToggleTarget}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {summary && summary.counted > 0 && (
        <p className="text-xs tabular-nums text-muted-foreground" data-testid="profit-summary">
          Net kâr aralığı (etkin kombinasyonlar, Etsy ücretleri düşülmüş): {usd(summary.min)} – {usd(summary.max)}; en düşük marj %
          {summary.minMargin.toFixed(0)}.{summary.missing > 0 && ` ${summary.missing} kombinasyonda maliyet/fiyat yok.`} Ayrıntı için hücrenin
          üzerine gelin.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Dolu kutu = etkin; çizgili kutu = devre dışı (Etsy&apos;de sunulmaz, fiyatı yine de saklanır). Enter / ↓ / ↑ komşu hücreye geçer,
        Tab yana ilerler, Ctrl+Boşluk hücreyi açıp kapatır; değişiklik kutudan çıkınca işlenir. Gri yazı, boş kutunun kullanacağı değerdir.
      </p>
    </div>
  );
}
