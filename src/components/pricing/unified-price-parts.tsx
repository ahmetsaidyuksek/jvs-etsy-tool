"use client";

// Birlesik fiyat tablosunun kucuk parcalari: fiyat kutusu (blur/Enter ile commit), ac/kapat kutusu, hucre.
import { memo, useCallback, useState } from "react";
import { Check, Minus } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { centsOf, usd } from "@/components/profiles/money";
import { validatePriceCents } from "@/lib/etsy/limits";
import type { ProfitResult } from "@/lib/profiles/fees";
import { cn } from "@/lib/utils";
import type { ToggleTarget, TriState, UTField } from "./unified-price-model";

export type ProfitFn = (priceCents: number, costCents: number) => ProfitResult | null;

export function isInvalidMoney(field: UTField, text: string): boolean {
  if (text.trim() === "") return false;
  const c = centsOf(text);
  if (c == null) return true;
  return field === "price" ? validatePriceCents(c, "Fiyat") != null : c < 0;
}

const INPUT_CLASS =
  "h-7 w-full min-w-0 rounded-md border border-input bg-transparent px-1.5 text-right text-xs tabular-nums outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30";

function moveFocus(from: HTMLInputElement, r: number, c: number, wrapColumn: boolean) {
  const scroll = from.closest("[data-ut-scroll]");
  if (!scroll) return;
  const find = (rr: number, cc: number) => scroll.querySelector<HTMLInputElement>(`input[data-ut-r="${rr}"][data-ut-c="${cc}"]`);
  let target = find(r, c);
  if (!target && wrapColumn && r > 0) target = find(0, c + 1);
  if (target) target.focus();
  else from.blur();
}

/**
 * Fiyat/maliyet kutusu. Yazarken yerel taslak tutulur; odak cikinca (blur) ya da Enter ile degisiklik commit edilir.
 * nav verilirse Enter/Asagi/Yukari komsu hucreye gider; Ctrl+Bosluk onToggleKey'i cagirir.
 */
export function PriceField({
  value,
  placeholder,
  onCommit,
  field,
  label,
  className,
  nav,
  onToggleKey,
}: {
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
  field: UTField;
  label: string;
  className?: string;
  nav?: { r: number; c: number };
  onToggleKey?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const bad = isInvalidMoney(field, shown);
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={bad ? true : undefined}
      className={cn(INPUT_CLASS, className)}
      placeholder={placeholder}
      value={shown}
      data-ut-r={nav?.r}
      data-ut-c={nav?.c}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === " " && (e.ctrlKey || e.metaKey) && onToggleKey) {
          e.preventDefault();
          onToggleKey();
          return;
        }
        if (!nav) {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          return;
        }
        if (e.key === "Enter" || e.key === "ArrowDown") {
          e.preventDefault();
          moveFocus(e.currentTarget, nav.r + 1, nav.c, e.key === "Enter");
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          moveFocus(e.currentTarget, nav.r - 1, nav.c, false);
        }
      }}
    />
  );
}

/** Ac/kapat kutusu (uc durumlu). Yalniz kendi durumu degisince yeniden cizilir. */
export const ToggleBox = memo(function ToggleBox({
  kind,
  a,
  b,
  state,
  label,
  onToggle,
  tabbable,
  className,
}: {
  kind: ToggleTarget["kind"];
  a?: string;
  b?: string;
  state: TriState;
  label: string;
  onToggle: (target: ToggleTarget, state: TriState) => void;
  tabbable?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === "mixed" ? "mixed" : state === "on"}
      aria-label={label}
      title={t("pup.toggleTitle", { label, action: state === "on" ? t("pup.turnOff") : t("pup.turnOn") })}
      tabIndex={tabbable ? 0 : -1}
      onClick={() => onToggle({ kind, a, b }, state)}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
        state === "off" ? "border-dashed bg-muted/60 text-transparent" : "border-primary bg-primary text-primary-foreground",
        state === "mixed" && "bg-primary/60",
        className,
      )}
    >
      {state === "on" ? <Check className="size-3" /> : state === "mixed" ? <Minus className="size-3" /> : null}
    </button>
  );
});

export type CellViewProps = {
  rowKey: string;
  colKey: string;
  r: number;
  c: number;
  field: UTField;
  value: string;
  placeholder: string;
  readOnly: boolean;
  hint: string;
  off: boolean;
  effPrice: number | null;
  effCost: number | null;
  /** Ac/kapat kutusu gosterilsin mi */
  canToggle: boolean;
  label: string;
  profit?: ProfitFn;
  onEdit: (rowKey: string, colKey: string, field: UTField, value: string) => void;
  onToggle: (target: ToggleTarget, state: TriState) => void;
};

/** Tek hucre: yalniz kendi ilkel degerleri degisince yeniden cizilir (400 hucrede her degisiklikte hepsi cizilmesin). */
export const CellView = memo(function CellView(p: CellViewProps) {
  const t = useT();
  const { rowKey, colKey, field, onEdit, onToggle, off } = p;
  const commit = useCallback((v: string) => onEdit(rowKey, colKey, field, v), [onEdit, rowKey, colKey, field]);
  const toggleKey = useCallback(
    () => onToggle({ kind: "cell", a: rowKey, b: colKey }, off ? "off" : "on"),
    [onToggle, rowKey, colKey, off],
  );

  let profitText: string | null = null;
  if (p.profit && p.effPrice != null && p.effPrice > 0 && p.effCost != null) {
    const pr = p.profit(p.effPrice, p.effCost);
    if (pr) profitText = t("pup.profit", { profit: usd(pr.profitCents), margin: pr.marginPct.toFixed(0) });
  }
  const title = [p.readOnly ? p.hint : null, off ? t("pup.disabledHint") : null, profitText]
    .filter(Boolean)
    .join(" · ");

  return (
    <td className={cn("border-b border-r p-0.5", off && "bg-muted/60")}>
      <div className={cn("flex w-24 items-center gap-1", off && "opacity-55")} title={title || undefined}>
        {p.canToggle && (
          <ToggleBox
            kind="cell"
            a={rowKey}
            b={colKey}
            state={off ? "off" : "on"}
            label={t("pup.comboAria", { label: p.label })}
            onToggle={onToggle}
          />
        )}
        {p.readOnly ? (
          <span
            className="h-7 min-w-0 flex-1 cursor-not-allowed truncate rounded-md bg-muted/40 px-1.5 text-right text-xs leading-7 tabular-nums text-muted-foreground"
            aria-label={t("pup.readOnlyAria", { label: p.label, field: field === "price" ? t("pup.fieldPrice") : t("pup.fieldCost") })}
          >
            {p.value || p.placeholder || "—"}
          </span>
        ) : (
          <PriceField
            label={`${p.label} ${field === "price" ? t("pup.fieldPrice") : t("pup.fieldCost")}`}
            value={p.value}
            placeholder={p.placeholder}
            field={field}
            onCommit={commit}
            nav={{ r: p.r, c: p.c }}
            onToggleKey={p.canToggle ? toggleKey : undefined}
          />
        )}
      </div>
    </td>
  );
});
