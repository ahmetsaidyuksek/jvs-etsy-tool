"use client";

// Ilan adaptoru: kombinasyon matrisi -> birlesik fiyat tablosu. Baslik girdileri etkilenen tum kombinasyonlara yazar.
import { useCallback, useMemo } from "react";
import { UnifiedPriceTable } from "@/components/pricing/unified-price-table";
import type { HeaderTarget, UTField } from "@/components/pricing/unified-price-model";
import { centsOf } from "@/components/profiles/money";
import type { PriceMatrixEntry, PriceVaryOn } from "@/lib/listing-types";
import type { PricingAxes } from "./listing-pricing-state";
import { applyCellPrice, applyHeaderPrice, applyToggle, listingTableModel } from "./listing-price-table-model";

export type ListingPriceTableProps = {
  axes: PricingAxes;
  mode: PriceVaryOn;
  matrix: PriceMatrixEntry[];
  /** Matrisi gunceller (kararli referans onerilir) */
  edit: (fn: (m: PriceMatrixEntry[]) => PriceMatrixEntry[]) => void;
};

const MODE_NOTE: Record<PriceVaryOn, string> = {
  none: "Tek fiyat: “Tümü” kutusu tüm kombinasyonlara yazılır; hücreler salt okunurdur.",
  size: "Satır başlığı o bedenin tüm renklerine, grup başlığı gruptaki tüm bedenlere yazılır. “karışık”, kombinasyonların farklı fiyatlı olduğunu gösterir. Hücreler salt okunurdur.",
  color: "Sütun başlığı o rengin tüm bedenlerine yazılır. “karışık”, kombinasyonların farklı fiyatlı olduğunu gösterir. Hücreler salt okunurdur.",
  both: "Her hücre kendi fiyatını alır. Satır, sütun, grup ve “Tümü” kutuları etkilenen tüm hücrelere birden yazar.",
  "variation:2": "Fiyat yalnızca 3. varyasyona göre değişir (yeni varyasyon düzenleyicisinde yönetilir).",
};

export function ListingPriceTable({ axes, mode, matrix, edit }: ListingPriceTableProps) {
  const model = useMemo(() => listingTableModel(axes, mode, matrix), [axes, mode, matrix]);

  const onHeaderEdit = useCallback(
    (target: HeaderTarget, field: UTField, value: string) => {
      if (field !== "price") return;
      const c = centsOf(value);
      if (c == null) return; // bos/gecersiz: degisiklik yok, kutu eski degere doner
      edit((m) => applyHeaderPrice(m, axes, target, c));
    },
    [edit, axes],
  );
  const onCellEdit = useCallback(
    (rowKey: string, colKey: string, field: UTField, value: string) => {
      if (field !== "price") return;
      const c = centsOf(value);
      if (c == null) return;
      edit((m) => applyCellPrice(m, axes, rowKey, colKey, c));
    },
    [edit, axes],
  );
  const onToggle = useCallback(
    (cellKeys: string[], enabled: boolean) => edit((m) => applyToggle(m, axes, cellKeys, enabled)),
    [edit, axes],
  );

  return (
    <UnifiedPriceTable
      mode={mode}
      rowLabel={axes.sizeName}
      colLabel={axes.colorName}
      {...model}
      canToggle
      supportsCost={false}
      description={MODE_NOTE[mode]}
      onHeaderEdit={onHeaderEdit}
      onCellEdit={onCellEdit}
      onToggle={onToggle}
    />
  );
}
