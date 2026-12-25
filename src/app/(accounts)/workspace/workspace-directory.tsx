"use client";
import { useState } from "react";
import { Check, LayoutGrid, Store } from "lucide-react";
import { toast } from "sonner";
import { useLocale, useT } from "@/lib/i18n/client";
import { sharedSwitcher } from "@/lib/i18n/dictionaries/shared-switcher";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { useTrackedTransition } from "@/lib/ux/pending";
import { searchKey, pageSize } from "@/lib/shop-directory";
import type { OwnerPage } from "@/lib/owner-directory";
import { SharedDirectory } from "@/components/shop-switcher";
import { Input } from "@/components/ui/input";
import { selectShopAction } from "../shops/actions";

type Mine={id:string;name:string;recent:boolean};
export function WorkspaceDirectory({mine,shared,active,sharedId}:{
  mine:Mine[];shared:OwnerPage;active:string|null;sharedId?:string;
}){
  const locale=useLocale(),t=useT(),d=sharedSwitcher[locale],labels=ownerLabels[locale];
  const [query,setQuery]=useState("");
  const [limit,setLimit]=useState(pageSize);
  const [pending,start]=useTrackedTransition();
  const term=query.trim();
  const matches=mine.filter(s=>searchKey(s.name).includes(searchKey(term)));
  function choose(id:string){
    start(async()=>{
      const result=await selectShopAction(id);
      if(result?.error)toast.error(result.error);
    });
  }
  return <>
    <Input type="search" maxLength={100} value={query} aria-label={labels.search} placeholder={labels.search}
      onChange={e=>{setQuery(e.target.value);setLimit(pageSize);}}/>
    <section aria-label={d.mine} className="space-y-3">
      <h2 className="text-lg font-semibold">{d.mine}</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {[...(!term?[{id:"all",name:t("shops.all"),recent:false}]:[]),...matches.slice(0,limit)].map(shop=>{
          const selected=!sharedId && active===shop.id;
          const Icon=shop.id==="all"?LayoutGrid:Store;
          return <button type="button" key={shop.id} aria-pressed={selected} disabled={pending} onClick={()=>choose(shop.id)}
            className="flex min-w-0 items-center gap-2 rounded-xl border bg-card px-4 py-3 text-left text-sm hover:bg-accent aria-pressed:border-primary/50 aria-pressed:bg-primary/5">
            <Icon className="size-4 shrink-0 text-muted-foreground"/>
            <span className="flex-1 truncate font-medium">{shop.name}</span>
            {selected?<Check aria-label={labels.current} className="size-4 text-primary"/>:
              shop.recent && <span className="text-xs text-muted-foreground">{labels.recent}</span>}
          </button>;
        })}
      </div>
      {matches.length>limit && <button type="button" className="text-sm text-primary" onClick={()=>setLimit(limit+pageSize)}>{labels.load}</button>}
      {!!term && !matches.length && <p className="text-sm text-muted-foreground">{labels.noMatches}</p>}
    </section>
    {shared.total>0 && <section aria-label={d.shared} className="space-y-2 border-t pt-4">
      <h2 className="text-lg font-semibold">{d.shared}</h2>
      <SharedDirectory initial={shared} term={term} selected={sharedId} pending={pending} choose={choose}/>
    </section>}
  </>;
}
