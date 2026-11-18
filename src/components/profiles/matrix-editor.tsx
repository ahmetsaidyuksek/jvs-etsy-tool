"use client";

import { useMemo, useState } from "react";
import { Eraser, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cellProfit, isOverProductLimit, productCount } from "@/lib/profiles/matrix";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { MAX_PRODUCTS } from "@/lib/profiles/types";
import { validatePriceCents } from "@/lib/etsy/limits";
import { cn } from "@/lib/utils";
import { MoneyInput, SimpleSelect, centsOf, marginClass, usd } from "./form-parts";

export type MatrixSize = { key: string; value: string; price: string; cost: string };
export type MatrixColor = { key: string; value: string };
export type CellState = { price: string; cost: string };
/** Anahtar: `${bedenKey}|${renkKey}` */
export type CellMap = Record<string, CellState>;

export const cellId = (sizeKey: string, colorKey: string) => `${sizeKey}|${colorKey}`;

const ALL = "__all__";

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

export function MatrixEditor({
  sizes,
  colors,
  cells,
  onCells,
  basePrice,
  baseCost,
  buyerShipping,
  feeConfig,
  sizeName,
  colorName,
}: {
  sizes: MatrixSize[];
  colors: MatrixColor[];
  cells: CellMap;
  onCells: (next: CellMap) => void;
  basePrice: string;
  baseCost: string;
  buyerShipping: string;
  feeConfig: Required<EtsyFeeConfig>;
  sizeName: string;
  colorName: string;
}) {
  const [scopeSize, setScopeSize] = useState(ALL);
  const [scopeColor, setScopeColor] = useState(ALL);
  const [fillPrice, setFillPrice] = useState("");
  const [fillCost, setFillCost] = useState("");
  const [delta, setDelta] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const namedSizes = sizes.filter((s) => s.value.trim());
  const namedColors = colors.filter((c) => c.value.trim());
  const baseP = centsOf(basePrice);
  const baseC = centsOf(baseCost);
  const ship = centsOf(buyerShipping);

  /** Hucre degerleri: hucre > beden > baz */
  const compute = useMemo(() => {
    return (s: MatrixSize, c: MatrixColor) => {
      const cell = cells[cellId(s.key, c.key)];
      const defPrice = centsOf(s.price) ?? baseP;
      const defCost = centsOf(s.cost) ?? baseC;
      const priceCents = centsOf(cell?.price ?? "") ?? defPrice;
      const costCents = centsOf(cell?.cost ?? "") ?? defCost;
      return { defPrice, defCost, priceCents, costCents };
    };
  }, [cells, baseP, baseC]);

  const sizeItems = [{ value: ALL, label: "Tümü (her satır)" }, ...namedSizes.map((s) => ({ value: s.key, label: s.value }))];
  const colorItems = [{ value: ALL, label: "Tümü (her sütun)" }, ...namedColors.map((c) => ({ value: c.key, label: c.value }))];

  function scope(): { s: MatrixSize; c: MatrixColor }[] {
    const out: { s: MatrixSize; c: MatrixColor }[] = [];
    for (const s of namedSizes) {
      if (scopeSize !== ALL && s.key !== scopeSize) continue;
      for (const c of namedColors) {
        if (scopeColor !== ALL && c.key !== scopeColor) continue;
        out.push({ s, c });
      }
    }
    return out;
  }

  function patchCells(fn: (cur: CellState, s: MatrixSize, c: MatrixColor) => CellState | null): number {
    const next = { ...cells };
    let n = 0;
    for (const { s, c } of scope()) {
      const id = cellId(s.key, c.key);
      const updated = fn(next[id] ?? { price: "", cost: "" }, s, c);
      if (updated == null) continue;
      n++;
      if (!updated.price && !updated.cost) delete next[id];
      else next[id] = updated;
    }
    onCells(next);
    return n;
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
    const n = patchCells((cur) => ({ price: p || cur.price, cost: c || cur.cost }));
    setMessage(`${n} hücre güncellendi.`);
  }

  function applyDelta() {
    const d = centsOf(delta);
    if (d == null) {
      setMessage("Geçerli bir fark girin (örn. 3 veya -1.5).");
      return;
    }
    let skipped = 0;
    const n = patchCells((cur, s, c) => {
      const { priceCents } = compute(s, c);
      if (priceCents == null || validatePriceCents(priceCents + d) != null) {
        skipped++;
        return null;
      }
      return { ...cur, price: ((priceCents + d) / 100).toFixed(2) };
    });
    setMessage(`${n} hücre güncellendi${skipped ? `, ${skipped} hücre atlandı (fiyat belirsiz veya 0.20 – 50,000 aralığı dışında kalır)` : ""}.`);
  }

  function clearScope() {
    const n = patchCells(() => ({ price: "", cost: "" }));
    setMessage(`${n} hücrenin özel ayarı temizlendi.`);
  }

  const over = isOverProductLimit(namedSizes.length, namedColors.length);
  const invalidPriceCells = Object.values(cells).filter(
    (c) => c.price.trim() !== "" && validatePriceCents(centsOf(c.price), "Hücre fiyatı") != null,
  ).length;

  return (
    <div className="space-y-4">
      <ProductCounter sizeCount={namedSizes.length} colorCount={namedColors.length} />

      {namedSizes.length === 0 || namedColors.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Beden × renk tablosu için en az bir beden ve bir renk ekleyin. Hücre boşsa beden fiyatı/maliyeti, o da boşsa baz
          değer kullanılır.
        </p>
      ) : (
        <>
          <div className="space-y-3 rounded-xl border p-3">
            <p className="text-sm font-medium">Toplu araçlar</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{sizeName.trim() || "Beden"}</Label>
                <SimpleSelect value={scopeSize} onChange={setScopeSize} items={sizeItems} />
              </div>
              <div className="space-y-1.5">
                <Label>{colorName.trim() || "Renk"}</Label>
                <SimpleSelect value={scopeColor} onChange={setScopeColor} items={colorItems} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Aşağıdaki işlemler seçili kapsamdaki hücrelere uygulanır (satır = bir beden, sütun = bir renk, ikisi de
              &quot;Tüm&quot; ise tablonun tamamı).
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
                      const cell = cells[id] ?? { price: "", cost: "" };
                      const v = compute(s, c);
                      const profit =
                        v.priceCents != null && v.costCents != null
                          ? cellProfit({ priceCents: v.priceCents, costCents: v.costCents }, ship, feeConfig)
                          : null;
                      const set = (patch: Partial<CellState>) => {
                        const merged = { ...cell, ...patch };
                        const next = { ...cells };
                        if (!merged.price && !merged.cost) delete next[id];
                        else next[id] = merged;
                        onCells(next);
                      };
                      return (
                        <TableCell key={c.key} className="align-top">
                          <div className="w-28 space-y-1">
                            <MoneyInput
                              className="h-7 px-1 pl-5 text-xs"
                              label={`${s.value} ${c.value} fiyat`}
                              value={cell.price}
                              placeholder={v.defPrice == null ? "fiyat" : (v.defPrice / 100).toFixed(2)}
                              onChange={(val) => set({ price: val })}
                              invalid={cell.price.trim() !== "" && validatePriceCents(centsOf(cell.price), "Hücre fiyatı") != null}
                            />
                            <MoneyInput
                              className="h-7 px-1 pl-5 text-xs"
                              label={`${s.value} ${c.value} maliyet`}
                              value={cell.cost}
                              placeholder={v.defCost == null ? "maliyet" : (v.defCost / 100).toFixed(2)}
                              onChange={(val) => set({ cost: val })}
                              invalid={cell.cost.trim() !== "" && centsOf(cell.cost) == null}
                            />
                            {profit ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={<p className="cursor-help whitespace-nowrap text-[11px] tabular-nums" />}
                                >
                                  <span>{usd(profit.profitCents)}</span>{" "}
                                  <span className={cn("font-medium", marginClass(profit.marginPct))}>
                                    {profit.marginPct.toFixed(0)}%
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <div className="space-y-0.5 tabular-nums">
                                    <div>Satış: {usd(profit.revenueCents - (ship ?? 0))}</div>
                                    <div>Etsy kesintisi: {usd(profit.feesCents)}</div>
                                    <div>Maliyet: {usd(profit.costCents)}</div>
                                    <div>Net kâr: {usd(profit.profitCents)}</div>
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <p className="text-[11px] text-muted-foreground">kâr: maliyet yok</p>
                            )}
                          </div>
                        </TableCell>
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
            (beden → baz) değeri kullanır. Altındaki satır net kâr ve marjdır (Etsy ücretleri düşülmüş; ücret oranları
            Ayarlar &gt; Etsy Ücretleri&apos;nden değiştirilebilir).
          </p>
        </>
      )}
    </div>
  );
}

