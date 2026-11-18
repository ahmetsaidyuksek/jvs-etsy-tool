"use client";

import { memo, useMemo, useState } from "react";
import { Eraser, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isOverProductLimit, productCount } from "@/lib/profiles/matrix";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { MAX_PRODUCTS, listSizeGroups } from "@/lib/profiles/types";
import { validatePriceCents } from "@/lib/etsy/limits";
import { cn } from "@/lib/utils";
import { MoneyInput, SimpleSelect } from "./form-parts";
import { centsOf, dollars } from "./money";
import {
  SCOPE_ALL,
  SCOPE_GROUP_PREFIX,
  cellId,
  computeCellValues,
  namedSizesOf,
  sizesInScope,
  type CellMap,
  type CellState,
  type GroupPriceMap,
  type PricingColorRow,
  type PricingSizeRow,
} from "./pricing-state";
import { ProfitBadge } from "./profit-badge";

export { cellId };
export type { CellMap, CellState };
export type MatrixSize = PricingSizeRow;
export type MatrixColor = PricingColorRow;

/** Canli "N beden x M renk = P urun / 400" sayaci. */
export function ProductCounter({ sizeCount, colorCount }: { sizeCount: number; colorCount: number }) {
  const total = productCount(sizeCount, colorCount);
  const over = isOverProductLimit(sizeCount, colorCount);
  return (
    <p
      className={cn(
        "rounded-lg border px-3 py-2 text-sm tabular-nums",
        over ? "border-destructive/50 bg-destructive/10 text-destructive" : "bg-muted/40 text-muted-foreground",
      )}
      role={over ? "alert" : undefined}
      data-testid="product-counter"
    >
      {sizeCount} beden × {colorCount} renk = <strong>{total}</strong> ürün / en fazla {MAX_PRODUCTS}
      {over && ` — Etsy sınırı aşıldı, kayıt engellenir. ${total - MAX_PRODUCTS} ürün fazla.`}
    </p>
  );
}

type MatrixCellProps = {
  id: string;
  label: string;
  price: string;
  cost: string;
  off: boolean;
  pricePh: string;
  costPh: string;
  priceCents: number;
  costCents: number | null;
  shipCents: number | null;
  feeConfig: Required<EtsyFeeConfig>;
  onPatch: (id: string, patch: Partial<CellState>) => void;
};

/** Tek hucre; yalniz kendi degerleri degisince yeniden cizilir (400 hucrede her tusta hepsi cizilmesin). */
const MatrixCell = memo(function MatrixCell(p: MatrixCellProps) {
  return (
    <TableCell className={cn("align-top", p.off && "bg-muted/40")}>
      <div className={cn("w-28 space-y-1", p.off && "opacity-50")} title={p.off ? "Devre dışı kombinasyon (Etsy'de sunulmaz)" : undefined}>
        <MoneyInput
          className="h-7 px-1 pl-5 text-xs"
          label={`${p.label} fiyat`}
          value={p.price}
          placeholder={p.pricePh}
          onChange={(val) => p.onPatch(p.id, { price: val })}
          invalid={p.price.trim() !== "" && validatePriceCents(centsOf(p.price), "Hücre fiyatı") != null}
        />
        <MoneyInput
          className="h-7 px-1 pl-5 text-xs"
          label={`${p.label} maliyet`}
          value={p.cost}
          placeholder={p.costPh}
          onChange={(val) => p.onPatch(p.id, { cost: val })}
          invalid={p.cost.trim() !== "" && centsOf(p.cost) == null}
        />
        <ProfitBadge priceCents={p.priceCents} costCents={p.costCents} shippingCents={p.shipCents} feeConfig={p.feeConfig} />
      </div>
    </TableCell>
  );
});

/**
 * "Beden ve renge göre" kipinin hucre tablosu (hucre > beden > grup > renk > baz) ve toplu araclar.
 * Kapsam secici bir beden, bir renk, bir beden GRUBU veya tumunu hedefler. Sunucu cagrisi yok.
 */
export function MatrixEditor({
  sizes,
  colors,
  groups,
  cells,
  onCells,
  basePrice,
  baseCost,
  buyerShipping,
  feeConfig,
  sizeName,
  colorName,
}: {
  sizes: PricingSizeRow[];
  colors: PricingColorRow[];
  groups: GroupPriceMap;
  cells: CellMap;
  /** Guncelleyici fonksiyon alir (kararli referans onerilir; hucreler memolanir) */
  onCells: (updater: (prev: CellMap) => CellMap) => void;
  basePrice: string;
  baseCost: string;
  buyerShipping: string;
  feeConfig: Required<EtsyFeeConfig>;
  sizeName: string;
  colorName: string;
}) {
  const [scopeSize, setScopeSize] = useState(SCOPE_ALL);
  const [scopeColor, setScopeColor] = useState(SCOPE_ALL);
  const [fillPrice, setFillPrice] = useState("");
  const [fillCost, setFillCost] = useState("");
  const [delta, setDelta] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const namedSizes = useMemo(() => namedSizesOf(sizes), [sizes]);
  const namedColors = useMemo(() => namedSizesOf(colors), [colors]);
  const ship = centsOf(buyerShipping);

  const calc = useMemo(
    () => computeCellValues({ mode: "both", basePrice, baseCost, sizes, colors, groups, cells }),
    [basePrice, baseCost, sizes, colors, groups, cells],
  );

  const groupNames = useMemo(() => listSizeGroups(namedSizes.map((s) => ({ value: s.value.trim() }))), [namedSizes]);
  const sizeItems = [
    { value: SCOPE_ALL, label: "Tümü (her satır)" },
    ...groupNames.map((g) => ({ value: `${SCOPE_GROUP_PREFIX}${g}`, label: `Grup: ${g}` })),
    ...namedSizes.map((s) => ({ value: s.key, label: s.value })),
  ];
  const colorItems = [
    { value: SCOPE_ALL, label: "Tümü (her sütun)" },
    ...namedColors.map((c) => ({ value: c.key, label: c.value })),
  ];
  // Silinen bir beden/renk kapsamda kaldiysa tumune dus
  const effSize = sizeItems.some((i) => i.value === scopeSize) ? scopeSize : SCOPE_ALL;
  const effColor = colorItems.some((i) => i.value === scopeColor) ? scopeColor : SCOPE_ALL;

  function scopeIds(): string[] {
    const ss = sizesInScope(namedSizes, effSize);
    const cc = effColor === SCOPE_ALL ? namedColors : namedColors.filter((c) => c.key === effColor);
    return ss.flatMap((s) => cc.map((c) => cellId(s.key, c.key)));
  }

  function patchScope(fn: (cur: CellState, id: string) => CellState | null): number {
    const ids = scopeIds();
    onCells((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const updated = fn(next[id] ?? { price: "", cost: "" }, id);
        if (updated == null) continue;
        if (!updated.price && !updated.cost && !updated.off) delete next[id];
        else next[id] = updated;
      }
      return next;
    });
    return ids.length;
  }

  function applyFill() {
    const p = fillPrice.trim();
    const c = fillCost.trim();
    if (!p && !c) {
      setMessage("Doldurmak için fiyat veya maliyet girin.");
      return;
    }
    if ((p && centsOf(p) == null) || (c && centsOf(c) == null)) {
      setMessage("Geçerli bir sayı girin.");
      return;
    }
    const priceProblem = p ? validatePriceCents(centsOf(p), "Hücre fiyatı") : null;
    if (priceProblem) {
      setMessage(priceProblem);
      return;
    }
    const n = patchScope((cur) => ({ ...cur, price: p || cur.price, cost: c || cur.cost }));
    setMessage(`${n} hücre güncellendi.`);
  }

  function applyDelta() {
    const d = centsOf(delta);
    if (d == null) {
      setMessage("Geçerli bir fark girin (örn. 3 veya -1.5).");
      return;
    }
    let skipped = 0;
    let done = 0;
    for (const id of scopeIds()) {
      const v = calc[id];
      if (!v || validatePriceCents(v.priceCents + d) != null) skipped++;
      else done++;
    }
    patchScope((cur, id) => {
      const v = calc[id];
      if (!v || validatePriceCents(v.priceCents + d) != null) return null;
      return { ...cur, price: ((v.priceCents + d) / 100).toFixed(2) };
    });
    setMessage(`${done} hücre güncellendi${skipped ? `, ${skipped} hücre atlandı (fiyat belirsiz veya 0.20 – 50,000 aralığı dışında kalır)` : ""}.`);
  }

  function clearScope() {
    // Fiyat/maliyeti temizler; devre disi bilgisi korunur
    const n = patchScope((cur) => ({ price: "", cost: "", ...(cur.off ? { off: true } : {}) }));
    setMessage(`${n} hücrenin özel fiyat/maliyeti temizlendi.`);
  }

  const onPatch = useMemo(
    () => (id: string, patch: Partial<CellState>) =>
      onCells((prev) => {
        const merged = { ...(prev[id] ?? { price: "", cost: "" }), ...patch };
        const next = { ...prev };
        if (!merged.price && !merged.cost && !merged.off) delete next[id];
        else next[id] = merged;
        return next;
      }),
    [onCells],
  );

  const over = isOverProductLimit(namedSizes.length, namedColors.length);
  const invalidPriceCells = Object.values(cells).filter(
    (c) => c.price.trim() !== "" && validatePriceCents(centsOf(c.price), "Hücre fiyatı") != null,
  ).length;

  if (namedSizes.length === 0 || namedColors.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Beden × renk tablosu için en az bir beden ve bir renk ekleyin. Hücre boşsa beden, grup, renk ve baz değerleri
        sırasıyla kullanılır.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border p-3">
        <p className="text-sm font-medium">Toplu araçlar</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{sizeName.trim() || "Beden"}</Label>
            <SimpleSelect value={effSize} onChange={setScopeSize} items={sizeItems} />
          </div>
          <div className="space-y-1.5">
            <Label>{colorName.trim() || "Renk"}</Label>
            <SimpleSelect value={effColor} onChange={setScopeColor} items={colorItems} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Aşağıdaki işlemler seçili kapsamdaki hücrelere uygulanır (satır = bir beden, grup = o gruptaki tüm bedenler,
          sütun = bir renk, ikisi de &quot;Tüm&quot; ise tablonun tamamı).
        </p>
        <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="fillPrice">Fiyat</Label>
              <div className="w-28">
                <MoneyInput id="fillPrice" value={fillPrice} onChange={setFillPrice} placeholder="fiyat" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fillCost">Maliyet</Label>
              <div className="w-28">
                <MoneyInput id="fillCost" value={fillCost} onChange={setFillCost} placeholder="maliyet" />
              </div>
            </div>
            <Button type="button" variant="outline" onClick={applyFill}>
              Kapsamı doldur
            </Button>
            <div className="space-y-1.5">
              <Label htmlFor="delta">Fiyat farkı (+/−)</Label>
              <div className="flex gap-2">
                <div className="w-28">
                  <MoneyInput id="delta" value={delta} onChange={setDelta} placeholder="+3.00" />
                </div>
                <Button type="button" variant="outline" onClick={applyDelta}>
                  <Plus /> Fiyata ekle
                </Button>
              </div>
            </div>
          </div>
          <div className="flex items-end">
            <Button type="button" variant="ghost" onClick={clearScope}>
              <Eraser /> Ayarları temizle
            </Button>
          </div>
        </div>
        {message && (
          <p className="text-xs text-muted-foreground" role="status">
            {message}
          </p>
        )}
      </div>

      <div className={cn("max-h-[34rem] overflow-auto rounded-xl border", over && "opacity-60")}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 z-10 min-w-24 bg-background">{sizeName.trim() || "Beden"}</TableHead>
              {namedColors.map((c) => (
                <TableHead key={c.key} className="min-w-32 whitespace-nowrap">
                  {c.value}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {namedSizes.map((s) => (
              <TableRow key={s.key}>
                <TableCell className="sticky left-0 z-10 bg-background font-medium">{s.value}</TableCell>
                {namedColors.map((c) => {
                  const id = cellId(s.key, c.key);
                  const cell = cells[id];
                  const v = calc[id];
                  return (
                    <MatrixCell
                      key={c.key}
                      id={id}
                      label={`${s.value} ${c.value}`}
                      price={cell?.price ?? ""}
                      cost={cell?.cost ?? ""}
                      off={cell?.off === true}
                      pricePh={v.defPrice > 0 ? dollars(v.defPrice) : "fiyat"}
                      costPh={v.defCost == null ? "maliyet" : dollars(v.defCost)}
                      priceCents={v.priceCents}
                      costCents={v.costCents}
                      shipCents={ship}
                      feeConfig={feeConfig}
                      onPatch={onPatch}
                    />
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {invalidPriceCells > 0 && (
        <p className="text-xs text-destructive" role="alert">
          {invalidPriceCells} hücrenin fiyatı geçersiz: hücre fiyatı $0.20 – $50,000 arasında olmalı.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Her hücrede üst kutu satış fiyatı, alt kutu üretim maliyetidir; boş bırakılan kutu gri yer tutucudaki
        (beden → grup → renk → baz) değeri kullanır. Altındaki satır net kâr ve marjdır (Etsy ücretleri düşülmüş; ücret
        oranları Ayarlar &gt; Etsy Ücretleri&apos;nden değiştirilebilir). Soluk hücreler devre dışı kombinasyonlardır.
      </p>
    </div>
  );
}
