"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { orderBySettings } from "@/lib/profile-media/options";
import { cn } from "@/lib/utils";

/** Kompakt cok secimli acilir liste: secili degerler tetikte " + " ile gorunur; sonuc ayar listesi sirasinda doner. */
export function MultiSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "Seçin",
  className,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Seçenekler (ayar listesi + varsa listede olmayan mevcut değerler) */
  options: string[];
  placeholder?: string;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button id={id} type="button" variant="outline" className={cn("justify-between gap-2 font-normal", className ?? "w-44")} />}
      >
        <span className={cn("truncate", value.length === 0 && "text-muted-foreground")}>{value.length > 0 ? value.join(" + ") : placeholder}</span>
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
            {o}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
