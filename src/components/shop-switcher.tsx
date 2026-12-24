"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Check, ChevronDown, LayoutGrid, Settings2, Store, Plus } from "lucide-react";
import { useRouter } from "@/lib/ux/router";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type ShopMenuEntry = { id: string; name: string | null; etsyShopId: string; source: string; archived: boolean };
export function ShopSwitcher({shops,desktop,onNavigate}:{shops:ShopMenuEntry[];desktop:boolean;onNavigate?:()=>void}) {
  const t=useT(),pathname=usePathname(),params=useSearchParams(),router=useRouter();
  const active=shops.filter(shop=>!shop.archived),legacy=active.find(shop=>shop.source==="legacy");
  const isManage=pathname==="/shops";
  const selected=isManage?shops.find(shop=>shop.id===params.get("shop")):legacy;
  const label=selected?(selected.name??"#"+selected.etsyShopId):isManage?t("shops.all"):t("shops.choose");
  const go=(href:string)=>{router.push(href);onNavigate?.();};
  return <div className={cn("shrink-0 px-3 pt-3",desktop&&"sb-collapsed:px-2")}>
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" data-testid="shop-switcher" aria-label={t("shops.choose")} title={label}
        className={cn("group flex w-full items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/30 px-2.5 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60 focus-visible:ring-2 focus-visible:ring-sidebar-ring",desktop&&"sb-collapsed:justify-center sb-collapsed:px-0")}/>}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Store className="size-4"/></span>
        <span className={cn("min-w-0 flex-1 text-left",desktop&&"sb-collapsed:sr-only")}><span className="block truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t("shops.workspaceShops")}</span><span className="block truncate font-semibold">{label}</span></span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform group-data-popup-open:rotate-180",desktop&&"sb-collapsed:hidden")}/>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" sideOffset={5} className="w-60 p-1.5 max-w-[calc(100vw-2rem)]">
        <DropdownMenuItem className="gap-2 py-2 cursor-pointer" onClick={()=>go("/shops")}><LayoutGrid/>{t("shops.all")}{isManage&&!selected&&<Check className="ml-auto text-primary"/>}</DropdownMenuItem>
        {active.map(shop=><DropdownMenuItem key={shop.id} className="gap-2 py-2 cursor-pointer" onClick={()=>go("/shops?shop="+encodeURIComponent(shop.id))}><Store/><span className="min-w-0 flex-1 truncate">{shop.name??"#"+shop.etsyShopId}</span>{selected?.id===shop.id&&<Check className="ml-auto text-primary"/>}</DropdownMenuItem>)}
        <DropdownMenuSeparator/>
        <DropdownMenuItem className="gap-2 py-2 cursor-pointer" onClick={()=>go("/shops")}><Settings2/>{t("shops.manage")}</DropdownMenuItem>
        <DropdownMenuItem className="gap-2 py-2 cursor-pointer" onClick={()=>go("/shops#add-shop")}><Plus/>{t("shops.add")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
