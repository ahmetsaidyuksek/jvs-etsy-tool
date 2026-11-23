"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  addStockCellsAction,
  adjustStockAction,
  createProductAction,
  deleteProductAction,
  seedGridFromProfileAction,
  setStockCellAction,
  updateProductAction,
  type StockActionResult,
} from "@/app/(dashboard)/satislar/stok/actions";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { compareSizes } from "@/lib/stock/resolve";
import type { ProductView } from "@/lib/stock/queries";
import { cn } from "@/lib/utils";

type ProfileOption = { id: string; name: string };

function useRun() {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  function run<T>(fn: () => Promise<StockActionResult<T>>, onOk?: (data: T) => void) {
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        const key = `stock.errors.${res.error}` as TranslationKey;
        const msg = t(key);
        toast.error(msg === key ? t("stock.errors.generic") : msg);
        return;
      }
      onOk?.(res.data);
      router.refresh();
    });
  }
  return { run, pending };
}

const cellTone = (q: number, th: number) => (q < 0 ? "border-destructive/60 bg-destructive/10 text-destructive" : q <= th ? "border-amber-500/60 bg-amber-500/10" : "");

function Cell({ productId, color, size, quantity, threshold }: { productId: string; color: string; size: string; quantity: number; threshold: number }) {
  const t = useT();
  const { run, pending } = useRun();
  const commit = (field: "quantity" | "threshold", raw: string) => {
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return;
    if (field === "quantity" ? n === quantity : n === threshold) return;
    run(() => setStockCellAction({ productId, color, size, [field]: n, reason: "correction" }));
  };
  return (
    <div className={cn("flex min-w-28 flex-col gap-1 rounded-md border p-1", cellTone(quantity, threshold))} data-testid={`stock-cell-${color}-${size}`}>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon-xs" aria-label={t("stock.grid.decrease")} disabled={pending} onClick={() => run(() => adjustStockAction({ productId, color, size, delta: -1, reason: "manual" }))}>
          <Minus className="size-3" />
        </Button>
        <input
          key={`q:${quantity}`}
          type="number"
          inputMode="numeric"
          aria-label={`${color} ${size} ${t("stock.grid.quantity")}`}
          defaultValue={quantity}
          disabled={pending}
          onBlur={(e) => commit("quantity", e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="h-7 w-14 rounded border bg-background px-1 text-center text-sm font-medium tabular-nums"
        />
        <Button type="button" variant="ghost" size="icon-xs" aria-label={t("stock.grid.increase")} disabled={pending} onClick={() => run(() => adjustStockAction({ productId, color, size, delta: 1, reason: "manual" }))}>
          <Plus className="size-3" />
        </Button>
      </div>
      <label className="flex items-center justify-center gap-1 text-[10px] text-muted-foreground">
        {t("stock.grid.thresholdShort")}
        <input
          key={`t:${threshold}`}
          type="number"
          min={0}
          inputMode="numeric"
          aria-label={`${color} ${size} ${t("stock.grid.threshold")}`}
          defaultValue={threshold}
          disabled={pending}
          onBlur={(e) => commit("threshold", e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="h-5 w-10 rounded border bg-background px-1 text-center text-[11px] tabular-nums text-foreground"
        />
      </label>
    </div>
  );
}

function ProductForm({ initial, onDone }: { initial?: ProductView; onDone: () => void }) {
  const t = useT();
  const { run, pending } = useRun();
  const [name, setName] = useState(initial?.name ?? "");
  const [garmentType, setGarmentType] = useState(initial?.garmentType ?? "");
  const [supplierCode, setSupplierCode] = useState(initial?.supplierCode ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const submit = () => {
    if (!name.trim()) return;
    const body = { name, garmentType, supplierCode, note };
    run(() => (initial ? updateProductAction({ id: initial.id, ...body }) : createProductAction(body)), () => {
      toast.success(t(initial ? "stock.products.updated" : "stock.products.created"));
      onDone();
    });
  };
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:col-span-2">
        {t("stock.products.name")}
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("stock.products.namePlaceholder")} maxLength={120} required data-testid="product-name" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("stock.products.garmentType")}
        <Input value={garmentType} onChange={(e) => setGarmentType(e.target.value)} placeholder={t("stock.products.garmentPlaceholder")} maxLength={40} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        {t("stock.products.supplierCode")}
        <Input value={supplierCode} onChange={(e) => setSupplierCode(e.target.value)} maxLength={60} data-testid="product-supplier-code" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
        {t("stock.products.note")}
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </label>
      <div className="flex items-end gap-2">
        <Button type="submit" size="sm" disabled={pending || !name.trim()} data-testid="product-save">
          {t("stock.products.save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          {t("stock.products.cancel")}
        </Button>
      </div>
    </form>
  );
}

function ProductCard({ product, profiles }: { product: ProductView; profiles: ProfileOption[] }) {
  const t = useT();
  const { run, pending } = useRun();
  const [editing, setEditing] = useState(false);
  const [colorInput, setColorInput] = useState("");
  const [sizeInput, setSizeInput] = useState("");
  const [seedProfile, setSeedProfile] = useState("");

  const { colors, sizes, byKey } = useMemo(() => {
    const colorList: string[] = [];
    const sizeList: string[] = [];
    const map = new Map<string, ProductView["stocks"][number]>();
    for (const s of product.stocks) {
      if (!colorList.some((c) => c.toLowerCase() === s.color.toLowerCase())) colorList.push(s.color);
      if (!sizeList.some((x) => x.toLowerCase() === s.size.toLowerCase())) sizeList.push(s.size);
      map.set(`${s.color.toLowerCase()}\u0000${s.size.toLowerCase()}`, s);
    }
    return { colors: colorList.sort((a, b) => a.localeCompare(b)), sizes: sizeList.sort(compareSizes), byKey: map };
  }, [product.stocks]);
  const low = product.stocks.filter((s) => s.quantity <= s.threshold).length;

  const added = (data: { count: number }) => toast.success(t("stock.grid.seeded", { count: data.count }));

  return (
    <Card data-testid={`product-${product.id}`}>
      <CardHeader className="flex-row flex-wrap items-center gap-2">
        <CardTitle className="text-base">{product.name}</CardTitle>
        {product.garmentType && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">{product.garmentType}</span>}
        {product.supplierCode && <span className="text-xs text-muted-foreground">{product.supplierCode}</span>}
        {low > 0 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">{t("stock.grid.lowCount", { count: low })}</span>}
        <div className="ml-auto flex gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing((v) => !v)}>
            <Pencil className="size-3.5" />
            {t("stock.products.edit")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            disabled={pending}
            onClick={() => {
              if (window.confirm(t("stock.products.deleteConfirm", { name: product.name }))) run(() => deleteProductAction({ id: product.id }), () => toast.success(t("stock.products.deleted")));
            }}
          >
            <Trash2 className="size-3.5" />
            {t("stock.products.delete")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {product.note && !editing && <p className="text-sm text-muted-foreground">{product.note}</p>}
        {editing && <ProductForm initial={product} onDone={() => setEditing(false)} />}

        {colors.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("stock.grid.empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-1 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-card px-2 text-left text-xs font-medium text-muted-foreground">{t("stock.grid.color")}</th>
                  {sizes.map((s) => (
                    <th key={s} className="px-2 text-center text-xs font-medium text-muted-foreground">
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {colors.map((c) => (
                  <tr key={c}>
                    <th className="sticky left-0 bg-card px-2 text-left text-sm font-medium whitespace-nowrap">{c}</th>
                    {sizes.map((s) => {
                      const cell = byKey.get(`${c.toLowerCase()}\u0000${s.toLowerCase()}`);
                      return (
                        <td key={s} className="align-top">
                          {cell ? (
                            <Cell productId={product.id} color={cell.color} size={cell.size} quantity={cell.quantity} threshold={cell.threshold} />
                          ) : (
                            <Button type="button" variant="ghost" size="icon-xs" aria-label={`${t("stock.grid.add")} ${c} ${s}`} disabled={pending} onClick={() => run(() => addStockCellsAction({ productId: product.id, cells: [{ color: c, size: s }] }))}>
                              <Plus className="size-3" />
                            </Button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("stock.grid.legend")}</p>

        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-t pt-3">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const color = colorInput.trim();
              if (!color) return;
              const cells = (sizes.length ? sizes : [sizeInput.trim() || "M"]).map((size) => ({ color, size }));
              run(() => addStockCellsAction({ productId: product.id, cells }), () => setColorInput(""));
            }}
          >
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("stock.grid.addColor")}
              <Input value={colorInput} onChange={(e) => setColorInput(e.target.value)} placeholder={t("stock.grid.colorPlaceholder")} maxLength={80} className="w-40" aria-label={t("stock.grid.addColor")} />
            </label>
            <Button type="submit" size="sm" variant="outline" disabled={pending || !colorInput.trim()}>
              <Plus className="size-3.5" />
              {t("stock.grid.add")}
            </Button>
          </form>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const size = sizeInput.trim();
              if (!size || colors.length === 0) return;
              const cells = colors.map((color) => ({ color, size }));
              run(() => addStockCellsAction({ productId: product.id, cells }), () => setSizeInput(""));
            }}
          >
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("stock.grid.addSize")}
              <Input value={sizeInput} onChange={(e) => setSizeInput(e.target.value)} placeholder={t("stock.grid.sizePlaceholder")} maxLength={40} className="w-32" aria-label={t("stock.grid.addSize")} />
            </label>
            <Button type="submit" size="sm" variant="outline" disabled={pending || !sizeInput.trim() || colors.length === 0}>
              <Plus className="size-3.5" />
              {t("stock.grid.add")}
            </Button>
          </form>
          {profiles.length > 0 && (
            <div className="flex items-end gap-2">
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                {t("stock.grid.seedFromProfile")}
                <select value={seedProfile} onChange={(e) => setSeedProfile(e.target.value)} className="h-8 w-48 rounded-md border bg-background px-2 text-sm text-foreground" aria-label={t("stock.grid.seedFromProfile")}>
                  <option value="">{t("stock.grid.seedPlaceholder")}</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="button" size="sm" variant="outline" disabled={pending || !seedProfile} onClick={() => run(() => seedGridFromProfileAction({ productId: product.id, profileId: seedProfile }), added)}>
                {t("stock.grid.add")}
              </Button>
            </div>
          )}
        </div>
        {profiles.length > 0 && <p className="text-xs text-muted-foreground">{t("stock.grid.seedHint")}</p>}
      </CardContent>
    </Card>
  );
}

export function StockManager({ products, profiles }: { products: ProductView[]; profiles: ProfileOption[] }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      <div>
        {adding ? (
          <Card>
            <CardContent>
              <ProductForm onDone={() => setAdding(false)} />
            </CardContent>
          </Card>
        ) : (
          <Button size="sm" onClick={() => setAdding(true)} data-testid="product-add">
            <Plus className="size-4" />
            {t("stock.products.add")}
          </Button>
        )}
      </div>
      {products.length === 0 && !adding ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("stock.products.empty")}</p>
      ) : (
        products.map((p) => <ProductCard key={p.id} product={p} profiles={profiles} />)
      )}
    </div>
  );
}
