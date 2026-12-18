"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { orderBySettings } from "@/lib/profile-media/options";
import { cn } from "@/lib/utils";

/** Kompakt cok secimli acilir liste: secili degerler tetikte " + " ile gorunur; sonuc ayar listesi sirasinda doner. */
export function MultiSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
  labels,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Seçenekler (ayar listesi + varsa listede olmayan mevcut değerler) */
  options: string[];
  placeholder?: string;
  className?: string;
  /** Değer -> görünen ad (ör. model kimliği -> model adı); yoksa değerin kendisi */
  labels?: Record<string, string>;
}) {
  const show = (v: string) => labels?.[v] ?? v;
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button id={id} type="button" variant="outline" className={cn("justify-between gap-2 font-normal", className ?? "w-44")} />}
      >
        <span className={cn("truncate", value.length === 0 && "text-muted-foreground")}>{value.length > 0 ? value.map(show).join(" + ") : (placeholder ?? t("pform.select"))}</span>
        <ChevronDown className="size-4 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o}
            checked={value.includes(o)}
            closeOnClick={false}
            onCheckedChange={(on) => onChange(orderBySettings(on ? [...value, o] : value.filter((x) => x !== o), options))}
          >
            {show(o)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type SingleOption = { value: string; label: string };

/**
 * Tek secimli acilir liste: MultiSelect ile AYNI tetik (outline dugme, ayni yukseklik/stil). Bos deger "" = secilmedi.
 * `clearLabel` verilirse listenin basinda bu etiketle "temizle" secenegi cikar (ör. "All" / "Not selected").
 */
export function SingleSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  clearLabel,
  className,
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  options: SingleOption[];
  placeholder?: string;
  clearLabel?: string;
  className?: string;
}) {
  const t = useT();
  const current = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button id={id} type="button" variant="outline" className={cn("justify-between gap-2 font-normal", className ?? "w-44")} />}
      >
        <span className={cn("truncate", !current && "text-muted-foreground")}>{current ? current.label : (placeholder ?? t("pform.select"))}</span>
        <ChevronDown className="size-4 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {clearLabel && (
          <DropdownMenuCheckboxItem checked={value === ""} onCheckedChange={() => onChange("")}>
            {clearLabel}
          </DropdownMenuCheckboxItem>
        )}
        {options.map((o) => (
          <DropdownMenuCheckboxItem key={o.value} checked={value === o.value} onCheckedChange={() => onChange(o.value)}>
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
