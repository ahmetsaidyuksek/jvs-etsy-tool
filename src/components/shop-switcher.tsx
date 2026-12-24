"use client";

import { toast } from "sonner";
import { usePathname, useSearchParams } from "next/navigation";
import { selectShopAction } from "@/app/(accounts)/shops/actions";
import { useTrackedTransition } from "@/lib/ux/pending";
import { Check, ChevronDown, LayoutGrid, Settings2, Store, Plus } from "lucide-react";
import { useRouter } from "@/lib/ux/router";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type ShopMenuEntry = { id: string; name: string | null; etsyShopId: string; source: string; archived: boolean };
export function ShopSwitcher({shops,selectedId,desktop,onNavigate}:{shops:ShopMenuEntry[];selectedId:string|null;desktop:boolean;onNavigate?:()=>void}) {
  const t=useT(),router=useRouter(),pathname=usePathname(),params=useSearchParams(),[pending,start]=useTrackedTransition();
  const active=shops.filter(shop=>!shop.archived);
  const selected=active.find(shop=>shop.id===selectedId);
  const label=selected?(selected.name??"#"+selected.etsyShopId):selectedId==="all"?t("shops.all"):t("shops.choose");
  const go=(href:string)=>{router.push(href);onNavigate?.();};
  const select=(id:string)=>start(async()=>{
    const result=await selectShopAction(id,pathname+(params.size?"?"+params.toString():""));
    if(result?.error)toast.error(result.error);
    else onNavigate?.();
  });
  return <div className={cn("shrink-0 px-3 pt-3",desktop&&"sb-collapsed:px-2")}>
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" data-testid="shop-switcher" disabled={pending} aria-busy={pending} aria-label={t("shops.choose")+" · "+label} title={label}
        className={cn("group flex w-full items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/30 px-2.5 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60 focus-visible:ring-2 focus-visible:ring-sidebar-ring",desktop&&"sb-collapsed:justify-center sb-collapsed:px-0")}/>}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary"><Store className="size-4"/></span>
        <span className={cn("min-w-0 flex-1 text-left",desktop&&"sb-collapsed:sr-only")}><span className="block truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t("shops.workspaceShops")}</span><span className="block truncate font-semibold">{label}</span></span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform group-data-popup-open:rotate-180",desktop&&"sb-collapsed:hidden")}/>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" sideOffset={5} className="w-60 max-h-[70vh] overflow-y-auto p-1.5 max-w-[calc(100vw-2rem)]">
        <DropdownMenuItem className="gap-2 py-2 cursor-pointer" disabled={pending} onClick={()=>select("all")}><LayoutGrid/>{t("shops.all")}{selectedId==="all"&&<Check className="ml-auto text-primary"/>}</DropdownMenuItem>
        {active.map(shop=><DropdownMenuItem key={shop.id} className="gap-2 py-2 cursor-pointer" disabled={pending} onClick={()=>select(shop.id)}><Store/><span className="min-w-0 flex-1 truncate">{shop.name??"#"+shop.etsyShopId}</span>{selected?.id===shop.id&&<Check className="ml-auto text-primary"/>}</DropdownMenuItem>)}
        <DropdownMenuSeparator/>
        <DropdownMenuItem className="gap-2 py-2 cursor-pointer" onClick={()=>go("/shops?view=manage")}><Settings2/>{t("shops.manage")}</DropdownMenuItem>
        <DropdownMenuItem className="gap-2 py-2 cursor-pointer" onClick={()=>go("/shops?view=manage#add-shop")}><Plus/>{t("shops.add")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
