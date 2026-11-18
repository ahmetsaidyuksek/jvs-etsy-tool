"use client";

import { memo, useCallback, useMemo, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sizeGroupOf } from "@/lib/profiles/types";
import { cn } from "@/lib/utils";
import {
  cellId,
  comboCounts,
  isCellOff,
  namedSizesOf,
  runsOfSizes,
  setCellsOff,
  type CellMap,
  type PricingColorRow,
  type PricingSizeRow,
} from "./pricing-state";

const NO_COMBOS_MESSAGE = "En az bir beden/renk kombinasyonu etkin olmalı";

/** Tek kombinasyon dugmesi; yalniz kendi `on` degeri degisince yeniden cizilir. */
const ToggleCell = memo(function ToggleCell({
  id,
  on,
  label,
  onToggle,
}: {
  id: string;
  on: boolean;
  label: string;
  onToggle: (id: string) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={() => onToggle(id)}
      className={cn(
        "mx-auto flex size-7 items-center justify-center rounded-md border text-xs transition-colors",
        on ? "border-primary bg-primary text-primary-foreground" : "border-dashed bg-muted/50 text-muted-foreground line-through",
      )}
    >
      {on ? <Check className="size-3.5" /> : <X className="size-3.5" />}
    </button>
  );
});

/** Satir/sutun/grup basligi: tamami acıksa hepsini kapatir, degilse hepsini acar. */
function BulkButton({ ids, cells, onBulk, label, children, className }: {
  ids: string[];
  cells: CellMap;
  onBulk: (ids: string[], off: boolean) => void;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const allOn = ids.every((id) => !isCellOff(cells, id));
  return (
    <button
      type="button"
      className={cn("rounded px-1 text-left hover:bg-muted", className)}
      title={`${label}: ${allOn ? "hepsini kapat" : "hepsini aç"}`}
      onClick={() => onBulk(ids, allOn)}
    >
      {children}
    </button>
  );
}

/**
 * Beden x renk kombinasyonlarini acip kapatma izgarasi. Devre disi kombinasyon Etsy'de sunulmaz.
 * Satir (beden), sutun (renk), grup ve grup x renk basliklari toplu acar/kapatir.
 * Veri sunucuya gitmez; `onCells` guncelleyici fonksiyon alir (kararli olmasi onerilir).
 */
export function ComboToggleGrid({
  sizes,
  colors,
  cells,
  onCells,
  sizeName,
  colorName,
}: {
  sizes: PricingSizeRow[];
  colors: PricingColorRow[];
  cells: CellMap;
  onCells: (updater: (prev: CellMap) => CellMap) => void;
  sizeName: string;
  colorName: string;
}) {
  const namedSizes = useMemo(() => namedSizesOf(sizes), [sizes]);
  const namedColors = useMemo(() => namedSizesOf(colors), [colors]);
  const runs = useMemo(() => runsOfSizes(namedSizes), [namedSizes]);
  const counts = comboCounts({ sizes, colors, cells });

  const onBulk = useCallback((ids: string[], off: boolean) => onCells((prev) => setCellsOff(prev, ids, off)), [onCells]);
  const onToggle = useCallback(
    (id: string) => onCells((prev) => setCellsOff(prev, [id], !(prev[id]?.off === true))),
    [onCells],
  );

  if (namedSizes.length === 0 || namedColors.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Kombinasyonları açıp kapatmak için en az bir beden ve bir renk ekleyin (tek özellikli ilanlarda tüm seçenekler
        açıktır).
      </p>
    );
  }

  const allIds = namedSizes.flatMap((s) => namedColors.map((c) => cellId(s.key, c.key)));
  const none = counts.enabled === 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p
          className={cn("rounded-lg border px-3 py-1.5 text-sm tabular-nums", none ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40")}
          role={none ? "alert" : undefined}
          data-testid="enabled-counter"
        >
          <strong>{counts.enabled}</strong> etkin / {counts.total} kombinasyon
          {none && ` — ${NO_COMBOS_MESSAGE}`}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => onBulk(allIds, false)}>
          Tümünü aç
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onBulk(allIds, true)}>
          Tümünü kapat
        </Button>
      </div>

      <div className="max-h-[30rem] overflow-auto rounded-xl border">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-20 bg-background">
            <tr>
              <th className="sticky left-0 z-30 min-w-28 bg-background p-1.5 text-left font-medium">
                {sizeName.trim() || "Beden"} \ {colorName.trim() || "Renk"}
              </th>
              {namedColors.map((c) => (
                <th key={c.key} className="min-w-14 p-1 font-medium">
                  <BulkButton
                    ids={namedSizes.map((s) => cellId(s.key, c.key))}
                    cells={cells}
                    onBulk={onBulk}
                    label={c.value}
                    className="max-w-20 truncate text-center"
                  >
                    {c.value}
                  </BulkButton>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((run, ri) => (
              <RunRows
                key={`${run.group ?? "_"}-${ri}`}
                group={run.group}
                sizes={run.sizes}
                allGroupSizes={run.group ? namedSizes.filter((s) => sizeGroupOf(s.value.trim()) === run.group) : []}
                colors={namedColors}
                cells={cells}
                onBulk={onBulk}
                onToggle={onToggle}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Dolu kutu = etkin; çizgili kutu = devre dışı (Etsy&apos;de sunulmaz, fiyatı yine de saklanır). Satır, sütun ve grup
        başlıklarına tıklayarak toplu açıp kapatabilirsiniz.
      </p>
    </div>
  );
}

function RunRows({
  group,
  sizes,
  allGroupSizes,
  colors,
  cells,
  onBulk,
  onToggle,
}: {
  group: string | null;
  sizes: PricingSizeRow[];
  allGroupSizes: PricingSizeRow[];
  colors: PricingColorRow[];
  cells: CellMap;
  onBulk: (ids: string[], off: boolean) => void;
  onToggle: (id: string) => void;
}) {
  return (
    <>
      {group && (
        <tr className="bg-muted/50">
          <td className="sticky left-0 z-10 bg-muted p-1 font-semibold">
            <BulkButton
              ids={allGroupSizes.flatMap((s) => colors.map((c) => cellId(s.key, c.key)))}
              cells={cells}
              onBulk={onBulk}
              label={group}
            >
              {group}
            </BulkButton>
          </td>
          {colors.map((c) => (
            <td key={c.key} className="p-1 text-center">
              <BulkButton
                ids={allGroupSizes.map((s) => cellId(s.key, c.key))}
                cells={cells}
                onBulk={onBulk}
                label={`${group} × ${c.value}`}
                className="text-[10px] text-muted-foreground"
              >
                tümü
              </BulkButton>
            </td>
          ))}
        </tr>
      )}
      {sizes.map((s) => (
        <tr key={s.key} className="border-t">
          <td className={cn("sticky left-0 z-10 bg-background p-1 font-medium", group && "pl-4")}>
            <BulkButton ids={colors.map((c) => cellId(s.key, c.key))} cells={cells} onBulk={onBulk} label={s.value}>
              {group ? s.value.trim().slice(group.length).replace(/^\s*\/\s*/, "") || s.value : s.value}
            </BulkButton>
          </td>
          {colors.map((c) => {
            const id = cellId(s.key, c.key);
            return (
              <td key={c.key} className="p-1">
                <ToggleCell id={id} on={!isCellOff(cells, id)} label={`${s.value} / ${c.value}`} onToggle={onToggle} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
