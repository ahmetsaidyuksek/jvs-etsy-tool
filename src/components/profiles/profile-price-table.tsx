"use client";

// Profil adaptoru: PricingState -> birlesik fiyat tablosu. Baslik/hucre duzenlemeleri mevcut profil durumuna kademe olarak yazilir.
import { useCallback, useMemo } from "react";
import { UnifiedPriceTable } from "@/components/pricing/unified-price-table";
import type { HeaderTarget, UTField } from "@/components/pricing/unified-price-model";
import type { PriceVaryOn } from "@/lib/listing-types";
import { cellProfit } from "@/lib/profiles/matrix";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { centsOf } from "./money";
import type { CellMap, GroupPriceMap, PricingColorRow, PricingSizeRow } from "./pricing-state";
import { cellKeysFor } from "@/components/pricing/unified-price-model";
import { fillCellField, fillValueOk, patchCellField, patchGroupField, profileTableModel } from "./profile-price-table-model";
import { setCellsOff } from "./pricing-state";

export type ProfilePriceTableProps = {
  mode: PriceVaryOn;
  sizeName: string;
  colorName: string;
  sizes: PricingSizeRow[];
  colors: PricingColorRow[];
  groups: GroupPriceMap;
  cells: CellMap;
  /** Dolar metinleri (form girdisi) */
  basePrice: string;
  baseCost: string;
  buyerShipping: string;
  feeConfig: Required<EtsyFeeConfig>;
  onBasePrice: (v: string) => void;
  onBaseCost: (v: string) => void;
  onSizePatch: (key: string, patch: Partial<Pick<PricingSizeRow, "price" | "cost">>) => void;
  onColorPatch: (key: string, patch: Partial<Pick<PricingColorRow, "price" | "cost">>) => void;
  onGroups: (updater: (prev: GroupPriceMap) => GroupPriceMap) => void;
  onCells: (updater: (prev: CellMap) => CellMap) => void;
};

const MODE_NOTE: Record<PriceVaryOn, string> = {
  none: "Tek fiyat: yalnızca “Tümü” kutusu düzenlenir; hücreler salt okunurdur.",
  size: "Fiyat satırdan girilir: grup başlığı gruptaki bedenlere, satır başlığı o bedenin tüm renklerine uygulanır (satır > grup > baz). Hücreler salt okunurdur.",
  color: "Fiyat sütundan girilir: sütun başlığı o rengin tüm bedenlerine uygulanır (sütun > baz). Hücreler salt okunurdur.",
  both: "Her hücre kendi fiyatını alır. Grup, satır, sütun ve “Tümü” kutuları kapsamındaki tüm hücrelere fiyat yazar (toplu doldurma); “karışık”, hücrelerin farklı olduğunu gösterir. Baz fiyat ayrı “Baz fiyat” kutusundan girilir.",
  "variation:2": "Fiyat yalnızca 3. varyasyona göre değişir (yeni varyasyon düzenleyicisinde yönetilir).",
};

export function ProfilePriceTable(props: ProfilePriceTableProps) {
  const { mode, sizes, colors, groups, cells, basePrice, baseCost, buyerShipping, feeConfig } = props;
  const model = useMemo(
    () => profileTableModel({ mode, basePrice, baseCost, buyerShipping, sizes, colors, groups, cells }),
    [mode, basePrice, baseCost, buyerShipping, sizes, colors, groups, cells],
  );
  const fill = model.headersFill;
  const ship = centsOf(buyerShipping);
  const profit = useCallback(
    (priceCents: number, costCents: number) => cellProfit({ priceCents, costCents }, ship, feeConfig),
    [ship, feeConfig],
  );

  const { onBasePrice, onBaseCost, onSizePatch, onColorPatch, onGroups, onCells } = props;
  const onHeaderEdit = useCallback(
    (target: HeaderTarget, field: UTField, value: string) => {
      if (fill) {
        // both: baslik = toplu doldurma (tek guncelleyici); bos/gecersiz yok sayilir
        if (!fillValueOk(field, value)) return;
        const keys = cellKeysFor(model.groups, model.columns, target.kind === "group" ? { kind: "group", a: target.key } : target.kind === "all" ? { kind: "all" } : { kind: target.kind, a: target.key });
        return onCells((prev) => fillCellField(prev, keys, field, value));
      }
      switch (target.kind) {
        case "all":
          return field === "price" ? onBasePrice(value) : onBaseCost(value);
        case "group":
          return onGroups((prev) => patchGroupField(prev, target.key, field, value));
        case "row":
          return onSizePatch(target.key, { [field]: value });
        case "col":
          return onColorPatch(target.key, { [field]: value });
      }
    },
    [fill, model.groups, model.columns, onBasePrice, onBaseCost, onGroups, onSizePatch, onColorPatch, onCells],
  );
  const onCellEdit = useCallback(
    (rowKey: string, colKey: string, field: UTField, value: string) =>
      onCells((prev) => patchCellField(prev, `${rowKey}|${colKey}`, field, value)),
    [onCells],
  );
  const onToggle = useCallback(
    (cellKeys: string[], enabled: boolean) => onCells((prev) => setCellsOff(prev, cellKeys, !enabled)),
    [onCells],
  );

  return (
    <UnifiedPriceTable
      mode={mode}
      rowLabel={props.sizeName.trim() || "Beden"}
      colLabel={props.colorName.trim() || "Renk"}
      {...model}
      supportsCost
      profit={profit}
      description={MODE_NOTE[mode]}
      onHeaderEdit={onHeaderEdit}
      onCellEdit={onCellEdit}
      onToggle={onToggle}
    />
  );
}
