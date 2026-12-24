"use client";

import Link from "@/components/ui/navigation-link";
import { LayoutList, Table2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { buildListingsHref, type ListingsFilters, type ListingsView } from "@/lib/listings/filters";
import { cn } from "@/lib/utils";
import { confirmDiscardUnsaved } from "./unsaved-guard";

/** Liste | Tablo gorunum anahtari. Gorunum URL'de (?view=table) tutulur; filtreler ve secim korunur. */
export function ViewSwitch({ view, filters }: { view: ListingsView; filters: ListingsFilters }) {
  const t = useT();
  const items: { id: ListingsView; label: string; Icon: typeof LayoutList }[] = [
    { id: "list", label: t("listings.view.list"), Icon: LayoutList },
    { id: "table", label: t("listings.view.table"), Icon: Table2 },
  ];
  return (
    <div role="group" aria-label={t("listings.view.label")} className="inline-flex rounded-lg bg-muted p-[3px]">
      {items.map(({ id, label, Icon }) => (
        <Link
          key={id}
          href={buildListingsHref(filters, { view: id })}
          replace
          scroll={false}
          aria-current={view === id ? "true" : undefined}
          onClick={(e) => {
            if (view !== id && !confirmDiscardUnsaved(t)) e.preventDefault();
          }}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
            view === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" /> {label}
        </Link>
      ))}
    </div>
  );
}
