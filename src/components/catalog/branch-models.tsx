"use client";

import {useState} from "react";
import {Box,Search} from "lucide-react";
import Link from "@/components/ui/navigation-link";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {useLocale,useT} from "@/lib/i18n/client";
import {mediaThumbUrl} from "@/lib/profile-media/client";
import {EMPTY_MODEL_FILTERS,filterModels,type ModelIndexRow} from "@/lib/brand-catalog/model-index";

const pageSize=36;
function Cover({imageId}:{imageId?:string}){
  const [failed,setFailed]=useState(false);
  return <div className="grid aspect-[2/1] place-items-center overflow-hidden bg-muted/50">
    {imageId&&!failed?
      // Private thumbnails are served through the existing authenticated media route.
      // eslint-disable-next-line @next/next/no-img-element
      <img loading="lazy" src={mediaThumbUrl(imageId,400)} alt="" onError={()=>setFailed(true)} className="size-full object-contain"/>
      :<Box aria-hidden className="size-10 text-muted-foreground/40" strokeWidth={1.25}/>}
  </div>;
}

export function BranchModels({rows}:{rows:ModelIndexRow[]}){
  const t=useT(),locale=useLocale();
  const [query,setQuery]=useState("");
  const [brandId,setBrand]=useState("");
  const [page,setPage]=useState(1);
  const brandName=(name:string)=>name.trim().toLowerCase()==="unbranded"?t("ctlg.explorer.unbranded"):name;
  const brands=[...new Map(rows.map(m=>[m.brandId,brandName(m.brand)])).entries()].sort((a,b)=>a[1].localeCompare(b[1],locale));
  const shown=filterModels(rows,{...EMPTY_MODEL_FILTERS,query,brandId},locale);
  const pages=Math.ceil(shown.length/pageSize),current=Math.max(1,Math.min(page,pages));
  const showCovers=rows.some(row=>row.imageId);
  const visible=shown.slice((current-1)*pageSize,current*pageSize);
  return <section data-testid="branch-models" className="space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-semibold">{t("ctlg.explorer.directModels")}</h2>
        <span aria-live="polite" className="text-xs tabular-nums text-muted-foreground">{shown.length===rows.length?rows.length:shown.length+" / "+rows.length}</span>
      </div>
      {!!rows.length&&<div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
        <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/>
          <Input type="search" className="pl-9" aria-label={t("ctlg.filters.search")} placeholder={t("ctlg.filters.search")} value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
        </label>
        <select className="h-9 max-w-[45%] min-w-0 truncate rounded-md border bg-card px-2 text-sm sm:max-w-48" aria-label={t("ctlg.allModels.brand")}
          value={brandId} onChange={e=>{setBrand(e.target.value);setPage(1);}}>
          <option value="">{t("ctlg.allModels.brand")} · {t("ctlg.allModels.all")}</option>
          {brands.map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
      </div>}
    </header>
    {visible.length?<ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {visible.map(m=><li key={m.id} className="min-w-0">
        <Link href={"/catalog?style="+encodeURIComponent(m.id)} data-testid={"model-"+m.id}
          className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/60">
          {showCovers&&<Cover key={m.imageId} imageId={m.imageId}/>}
          <div className="flex min-h-28 flex-1 flex-col gap-1.5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
              <span className="break-all font-medium text-primary">{brandName(m.brand)}</span>
              {m.code&&<span className="break-all rounded bg-muted px-1.5 py-0.5 font-mono">{m.code}</span>}
            </div>
            <p className="break-words font-semibold group-hover:text-primary">{m.name}</p>
            <div className="mt-auto flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
              <span className="break-words">{m.subcategory||t("ctlg.subcategories.unassigned")}</span>
              {!!m.colorCount&&<span>{t("ctlg.allModels.colorsCount",{count:m.colorCount})}</span>}
            </div>
          </div>
        </Link>
      </li>)}
    </ul>:<div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
      <p>{t(rows.length?"ctlg.allModels.noResults":"ctlg.explorer.emptyBranch")}</p>
      {!!rows.length&&<Button variant="ghost" onClick={()=>{setQuery("");setBrand("");setPage(1);}}>{t("ctlg.allModels.reset")}</Button>}
    </div>}
    {pages>1&&<div className="flex items-center justify-center gap-3">
      <Button variant="outline" disabled={current===1} onClick={()=>setPage(current-1)}>{t("ctlg.allModels.prev")}</Button>
      <span className="text-sm tabular-nums">{current} / {pages}</span>
      <Button variant="outline" disabled={current===pages} onClick={()=>setPage(current+1)}>{t("ctlg.allModels.next")}</Button>
    </div>}
  </section>;
}
