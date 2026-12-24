"use client";

import Link from "@/components/ui/navigation-link";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export function CatalogTabs({active}: {active:"categories"|"brands"|"models"}) {
  const t=useT();
  const tabs=[
    {id:"categories",label:t("ctlg.directory.categories"),href:"/catalog"},
    {id:"brands",label:t("ctlg.directory.title"),href:"/catalog/brands"},
    {id:"models",label:t("ctlg.allModels.title"),href:"/catalog/models"},
  ];
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
    <nav aria-label={t("ctlg.title")} className="flex min-w-0 flex-wrap gap-1 rounded-lg bg-muted/50 p-1">
      {tabs.map(tab=><Link key={tab.id} href={tab.href} aria-current={active===tab.id?"page":undefined} className={cn("rounded-md px-3 py-1.5 text-sm font-medium transition-colors",active===tab.id?"bg-card text-foreground shadow-xs":"text-muted-foreground hover:bg-background hover:text-foreground")} data-testid={`catalog-tab-${tab.id}`}>{tab.label}</Link>)}
    </nav>
    <Link href="/catalog/create-profile" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90" data-testid="catalog-compose">{t("ctlg.multi.title")}</Link>
  </div>;
}
