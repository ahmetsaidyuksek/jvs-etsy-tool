"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/**
 * Coklu deger girisi: TABLO. Her deger ayri bir satirdir (yerinde duzenlenir, siralanir, silinir); yeni deger alttaki
 * metin kutusuna yazilip "Ekle" / Enter ile TEK TEK eklenir. Virgulle bolme YOK (virgul degerin parcasidir).
 * `check`: yeni deger icin hata metni (null = gecerli). `normalize`: eklenirken (ve duzenlemede) uygulanir.
 */
export function ListTable({
  id,
  value,
  onChange,
  max,
  maxLength = 60,
  placeholder,
  presets,
  check,
  normalize = (s) => s.trim(),
  invalid,
  countChars,
  emptyText,
  extra,
  testId,
  disabled,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
  maxLength?: number;
  placeholder?: string;
  /** Tek tikla eklenen hazir degerler (eklenmis olanlar gizlenir) */
  presets?: readonly string[];
  check?: (v: string, list: string[]) => string | null;
  normalize?: (v: string) => string;
  /** Mevcut satir icin hata (kirmizi gosterilir) */
  invalid?: (v: string) => string | null;
  /** Karakter sayaci (ornegin Etsy etiket kurali) */
  countChars?: (v: string) => number;
  emptyText?: string;
  /** Tablonun altina ek icerik (ornegin hazir setler) */
  extra?: ReactNode;
  testId?: string;
  disabled?: boolean;
}) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const same = (a: string, b: string) => a.toLocaleLowerCase("tr") === b.toLocaleLowerCase("tr");
  const atLimit = max != null && value.length >= max;
  const len = (s: string) => (countChars ? countChars(s) : s.length);

  function add(raw: string): boolean {
    const v = normalize(raw);
    if (!v) return false;
    let problem: string | null = null;
    if (len(v) > maxLength) problem = t("lt.tooLong", { max: maxLength });
    else if (value.some((x) => same(x, v))) problem = t("lt.duplicate", { value: v });
    else if (atLimit) problem = t("lt.limit", { max: max ?? 0 });
    else problem = check?.(v, value) ?? null;
    setErr(problem);
    if (problem) return false;
    onChange([...value, v]);
    return true;
  }
  const commit = () => {
    if (add(draft)) setDraft("");
  };
  const move = (i: number, d: -1 | 1) => {
    const n = [...value];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    onChange(n);
  };
  const edit = (i: number, raw: string) => onChange(value.map((x, j) => (j === i ? raw : x)));
  const tidy = (i: number) => {
    const v = normalize(value[i] ?? "");
    if (!v) return onChange(value.filter((_, j) => j !== i));
    if (v !== value[i]) onChange(value.map((x, j) => (j === i ? v : x)));
  };
  const firstBad = invalid ? value.map(invalid).find((x) => x) : null;
  const shownPresets = (presets ?? []).filter((p) => !value.some((x) => same(x, p)));

  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <tbody>
            {value.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-2 text-xs text-muted-foreground">
                  {emptyText ?? t("lt.empty")}
                </td>
              </tr>
            )}
            {value.map((v, i) => {
              const bad = invalid?.(v) ?? (len(v) > maxLength ? t("lt.tooLong", { max: maxLength }) : null);
              return (
                <tr key={i} className="border-b last:border-b-0" data-testid={testId ? `${testId}-row` : undefined}>
                  <td className="w-8 px-2 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</td>
                  <td className="px-1 py-1">
                    <Input className={cn("h-8", bad && "border-destructive text-destructive")} value={v} disabled={disabled} aria-label={t("lt.valueAria", { n: i + 1 })} aria-invalid={bad ? true : undefined} title={bad ?? undefined} onChange={(e) => edit(i, e.target.value)} onBlur={() => tidy(i)} />
                  </td>
                  {countChars && <td className={cn("w-12 text-xs tabular-nums", bad ? "text-destructive" : "text-muted-foreground")}>{`${len(v)}/${maxLength}`}</td>}
                  <td className="w-28 pr-1 text-right whitespace-nowrap">
                    <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || i === 0} aria-label={t("lt.up")} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" disabled={disabled || i === value.length - 1} aria-label={t("lt.down")} onClick={() => move(i, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={t("lt.remove", { value: v })} onClick={() => (onChange(value.filter((_, j) => j !== i)), setErr(null))}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex items-center gap-2 border-t bg-muted/30 p-1.5">
          <Input
            id={id}
            className="h-8 flex-1"
            value={draft}
            maxLength={maxLength + 20}
            disabled={disabled || atLimit}
            placeholder={atLimit ? t("lt.limit", { max: max ?? 0 }) : (placeholder ?? t("lt.addPh"))}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              }
            }}
            data-testid={testId ? `${testId}-input` : undefined}
          />
          {draft && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{`${len(normalize(draft))}/${maxLength}`}</span>}
          {max != null && <span className={cn("shrink-0 text-xs tabular-nums", value.length > max ? "text-destructive" : "text-muted-foreground")}>{`${value.length}/${max}`}</span>}
          <Button type="button" size="sm" variant="outline" disabled={disabled || !draft.trim() || atLimit} onClick={commit} data-testid={testId ? `${testId}-add` : undefined}>
            <Plus /> {t("lt.add")}
          </Button>
        </div>
      </div>
      {shownPresets.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {shownPresets.map((p) => (
            <button key={p} type="button" disabled={disabled || atLimit} className="rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted disabled:opacity-50" onClick={() => add(p)}>
              + {p}
            </button>
          ))}
        </div>
      )}
      {extra}
      {(err ?? firstBad) && <p className="text-xs text-destructive">{err ?? firstBad}</p>}
    </div>
  );
}
