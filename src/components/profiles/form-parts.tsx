"use client";

import { storageKeyForView } from "@/lib/browser-scope";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Option } from "@/lib/etsy/options";

export const NONE = "__none__";

let seq = 0;
export const nextKey = () => `r${++seq}`;

export { centsOf, dollars, num, usd } from "./money";

export function splitList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function marginClass(pct: number): string {
  if (pct < 15) return "text-destructive";
  if (pct < 30) return "text-amber-600 dark:text-amber-400";
  return "text-emerald-600 dark:text-emerald-400";
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-destructive">{message}</p> : null;
}

/** Açılıp kapanabilen alt bölüm (başlık + özet). Durum üst bileşende tutulur. `actions`: başlığın sağındaki düğmeler (ayrı tıklanır). */
export function CollapsiblePanel({
  id,
  title,
  summary,
  open,
  onToggle,
  hasError,
  errorLabel,
  actions,
  children,
}: {
  id: string;
  title: string;
  summary?: ReactNode;
  open: boolean;
  onToggle: () => void;
  hasError?: boolean;
  /** Hata varken başlıkta gösterilen metin */
  errorLabel?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const bodyId = `${id}-panel`;
  return (
    <div id={id} className={cn("rounded-lg border", hasError && "border-destructive/60")} data-open={open ? "true" : "false"}>
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-muted/40"
        >
          <ChevronRight className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} />
          <span className="font-medium">{title}</span>
          {hasError && <span className="text-xs text-destructive">{errorLabel ?? t("pform.errorLabel")}</span>}
          {summary && <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5 text-right text-xs text-muted-foreground tabular-nums">{summary}</span>}
        </button>
        {actions && <div className="flex shrink-0 items-center pr-2">{actions}</div>}
      </div>
      {open && (
        <div id={bodyId} className="space-y-5 border-t px-4 py-4">
          {children}
        </div>
      )}
    </div>
  );
}

/** Birden çok paneli açık/kapalı tutar; tercih tarayıcıda saklanır (yoksa varsayılan). */
const PANEL_EVENT = "panel-state-change";

function readPanelRaw(storageKey: string): string | null {
  try {
    return window.localStorage.getItem(storageKeyForView(storageKey, true));
  } catch {
    return null;
  }
}

export function usePanelState<K extends string>(storageKey: string, keys: readonly K[], defaultOpen: K[]) {
  // Kayıtlı tercih (sunucuda ve depolama yoksa null → varsayılan); hidrasyon güvenli.
  const raw = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(PANEL_EVENT, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(PANEL_EVENT, onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    () => readPanelRaw(storageKey),
    () => null,
  );
  const [fallback, setFallback] = useState<string | null>(null);
  const source = raw ?? fallback;
  const open = useMemo(() => {
    const out = Object.fromEntries(keys.map((k) => [k, defaultOpen.includes(k)])) as Record<K, boolean>;
    if (!source) return out;
    try {
      const saved = JSON.parse(source) as Partial<Record<K, boolean>>;
      for (const k of keys) if (typeof saved[k] === "boolean") out[k] = saved[k] as boolean;
    } catch {
      // bozuk kayıt: varsayılan
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  const write = (next: Record<K, boolean>) => {
    const text = JSON.stringify(next);
    setFallback(text); // depolama yoksa da bu oturumda çalışsın
    try {
      window.localStorage.setItem(storageKeyForView(storageKey, true), text);
    } catch {
      // yok say
    }
    window.dispatchEvent(new Event(PANEL_EVENT));
  };
  return {
    open,
    toggle: (k: K) => write({ ...open, [k]: !open[k] }),
    set: (k: K, value: boolean) => write({ ...open, [k]: value }),
    setAll: (value: boolean) => write(Object.fromEntries(keys.map((k) => [k, value])) as Record<K, boolean>),
  };
}

export function Section({
  id,
  title,
  description,
  actions,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  /** Başlığın sağındaki düğmeler */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card id={id}>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  );
}

export function MoneyInput({
  id,
  value,
  onChange,
  placeholder = "0.00",
  invalid,
  label,
  className,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  invalid?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">$</span>
      <Input
        id={id}
        aria-label={label}
        inputMode="decimal"
        className={`pl-6 ${className ?? ""}`}
        placeholder={placeholder}
        value={value}
        aria-invalid={invalid ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function MoveButtons({ index, count, onMove }: { index: number; count: number; onMove: (from: number, to: number) => void }) {
  const t = useT();
  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("pform.moveUp")} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("pform.moveDown")} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
        <ArrowDown />
      </Button>
    </>
  );
}

/** Etsy'den yuklenen secenekler arasindan secim; ilk secenek "Varsayilani kullan". */
export function OptionSelect({
  id,
  value,
  onChange,
  items,
  placeholder,
  noneLabel,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  items: Option[];
  placeholder: string;
  noneLabel?: string;
}) {
  const t = useT();
  const noneText = noneLabel ?? t("pform.useDefault");
  const all = useMemo(() => [{ value: NONE, label: noneText }, ...items], [items, noneText]);
  // Kayitli deger listede yoksa (ornegin baska bir magaza) yine de gorunsun
  const known = value === "" || items.some((i) => i.value === value);
  const shown = known ? all : [...all, { value, label: `#${value}` }];
  return (
    <Select value={value === "" ? NONE : value} onValueChange={(v) => onChange(v == null || v === NONE ? "" : String(v))} items={shown}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {shown.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Basit secim kutusu (Select) — items: {value,label}. */
export function SimpleSelect({
  id,
  value,
  onChange,
  items,
  className,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  items: Option[];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => v != null && onChange(String(v))} items={items}>
      <SelectTrigger id={id} className={className ?? "w-full"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
