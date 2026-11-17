"use client";

import { useMemo, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Option } from "@/lib/etsy/options";

export const NONE = "__none__";

let seq = 0;
export const nextKey = () => `r${++seq}`;

export function dollars(cents: number | null): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

/** Bos -> null; gecersiz -> NaN (zod "sayi olmali" der); "12,5" ve "12.5" kabul edilir. */
export function num(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  return Number(t);
}

export function centsOf(s: string): number | null {
  const n = num(s);
  return n == null || Number.isNaN(n) ? null : Math.round(n * 100);
}

export function splitList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function usd(cents: number): string {
  return `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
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

export function Section({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card id={id}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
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
  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Yukarı taşı" disabled={index === 0} onClick={() => onMove(index, index - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Aşağı taşı" disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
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
  noneLabel = "Varsayılanı kullan",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  items: Option[];
  placeholder: string;
  noneLabel?: string;
}) {
  const all = useMemo(() => [{ value: NONE, label: noneLabel }, ...items], [items, noneLabel]);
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
