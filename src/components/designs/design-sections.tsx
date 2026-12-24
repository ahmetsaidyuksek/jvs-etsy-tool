"use client";

import Link from "@/components/ui/navigation-link";
import { useState } from "react";
import { ArrowRight, FolderOpen, ImageOff, Search, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";

type DesignSection = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  skuCount: number;
  previewSkuIds: string[];
};

function Thumbnail({ id }: { id: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <div className="flex h-full items-center justify-center text-muted-foreground"><ImageOff className="size-5" /></div>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- authenticated Drive thumbnail route
    <img src={`/api/drive/thumbnail/sku/${id}?size=200`} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full min-w-0 w-full object-contain p-1.5" />
  );
}

export function DesignSections({ sections }: { sections: DesignSection[] }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase();
  const shown = sections.filter((s) => `${s.name} ${s.code}`.toLocaleLowerCase().includes(q));

  return (
    <div className="space-y-4" data-testid="design-library">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" placeholder={t("gen.search")} aria-label={t("gen.search")} />
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">{t("designLibrary.summary", { sections: sections.length, skus: sections.reduce((n, s) => n + s.skuCount, 0) })}</span>
        <Link href="/designs?view=upload" className={buttonVariants({ variant: "outline", className: "sm:ml-auto" })}>
          <Upload /> {t("nav.items.upload")}
        </Link>
      </div>
      {sections.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <p>{t("sections.emptyTitle")}</p>
          <Link href="/designs?view=folders" className="mt-2 inline-block font-medium underline underline-offset-4">{t("sections.folders")}</Link>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("gen.noMatch")}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((s) => (
            <li key={s.id}>
              <Link href={`/designs/${s.id}`} data-testid={`design-section-${s.code}`} className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-2">
                <div className="grid h-32 grid-cols-4 gap-0.5 overflow-hidden bg-muted">
                  {s.previewSkuIds.length === 0 ? (
                    <div className="col-span-4 flex items-center justify-center text-muted-foreground"><FolderOpen className="size-9" /></div>
                  ) : (
                    s.previewSkuIds.map((id) => <Thumbnail key={id} id={id} />)
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <p className="flex items-center gap-2 font-semibold">
                    <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 break-words">{s.name}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs font-normal text-muted-foreground">{s.code}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{t("designLibrary.skuCount", { count: s.skuCount })}</Badge>
                    {!s.isActive && <Badge variant="outline">{t("sections.inactive")}</Badge>}
                  </div>
                  <span className="mt-auto flex items-center justify-between pt-1 text-xs text-muted-foreground">
                    {s.skuCount === 0 ? t("designLibrary.empty") : t("designLibrary.open")}
                    <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
