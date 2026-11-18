"use client";

import { isOverProductLimit, productCount } from "@/lib/profiles/matrix";
import { MAX_PRODUCTS } from "@/lib/profiles/types";
import { cn } from "@/lib/utils";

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
