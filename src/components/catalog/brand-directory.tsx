"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { Plus,Search,Tag,Folder } from "lucide-react";
import { toast } from "sonner";
import { createDirectoryBrandAction } from "@/app/(dashboard)/catalog/actions";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter } from "@/components/ui/dialog";
import { Crumbs,GRID,NavCard } from "./catalog-cards";
import type { DirectoryBrandCard,DirectoryModel } from "@/lib/brand-catalog/brand-directory";

export function BrandDirectory({brands}:{brands:DirectoryBrandCard[]}) {
  const t=useT();
  const router=useRouter();
  const [q,setQ]=useState("");
  const [open,setOpen]=useState(false);
  const [name,setName]=useState("");
  const [pending,start]=useTransition();
  const shown=brands.filter(b=>b.name.toLowerCase().includes(q.trim().toLowerCase()));
  function add(){
    if(pending||!name.trim())return;
    start(async()=>{
      try{
        const result=await createDirectoryBrandAction(name);
        if(!result.ok){toast.error(result.error);return;}
        toast.success(t("ctlg.directory.added",{name:result.data.name}));
        setOpen(false);setName("");router.refresh();
      }catch{toast.error(t("brand.actions.failed"));}
    });
  }
  return <div className="space-y-5" data-testid="brand-directory">
    <div><h1 className="text-xl font-semibold tracking-tight">{t("ctlg.directory.title")}</h1><p className="text-sm text-muted-foreground">{t("ctlg.directory.hint")}</p></div>
    <div className="relative w-full sm:w-80"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input className="pl-9" aria-label={t("ctlg.directory.search")} placeholder={t("ctlg.directory.search")} value={q} onChange={e=>setQ(e.target.value)}/></div>
    <ul className={GRID}>
      {shown.map(b=><NavCard key={b.id} href={`/catalog/brands?brand=${encodeURIComponent(b.id)}`} title={<span className="flex items-center gap-2"><Tag className="size-4 shrink-0 text-muted-foreground"/>{b.name}</span>} testId={`directory-brand-${b.id}`}>
        <span className="text-sm text-muted-foreground">{t("ctlg.directory.counts",{categories:b.categories,models:b.models})}</span>
      </NavCard>)}
      <li><button type="button" data-ux-card="" data-testid="directory-add-brand" onClick={()=>{setName("");setOpen(true);}} className="group flex h-full min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-muted-foreground/30 bg-muted/10 p-4 text-center text-sm font-medium text-muted-foreground hover:border-primary/50 hover:bg-muted/50 hover:text-foreground">
        <span className="rounded-lg bg-muted p-2 group-hover:bg-background"><Plus className="size-5"/></span>{t("ctlg.directory.add")}
      </button></li>
    </ul>
    {q&&!shown.length&&<p className="text-sm text-muted-foreground">{t("ctlg.directory.noResults")}</p>}
    <Dialog open={open} onOpenChange={o=>!pending&&setOpen(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t("ctlg.directory.add")}</DialogTitle><DialogDescription>{t("ctlg.directory.addHint")}</DialogDescription></DialogHeader>
        <form onSubmit={e=>{e.preventDefault();add();}} className="space-y-4">
          <Input autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder={t("ctlg.brands.newPlaceholder")} aria-label={t("ctlg.brands.newPlaceholder")} data-testid="directory-brand-name"/>
          <DialogFooter><Button type="submit" busy={pending} disabled={pending||!name.trim()}>{t("ctlg.directory.add")}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>;
}

export function DirectoryBrandDetail({brand,models}:{brand:{id:string;name:string};models:(DirectoryModel&{path:string})[]}) {
  const t=useT();
  const [q,setQ]=useState("");
  const filtered=models.filter(m=>[m.name,m.code,m.path].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  const groups=new Map<string,{path:string;href:string;items:typeof filtered}>();
  for(const m of filtered){
    const key=m.categoryId+":"+(m.subcategoryId??"");
    if(!groups.has(key))groups.set(key,{path:m.path,href:`/catalog?cat=${encodeURIComponent(m.categoryId)}`+(m.subcategoryId?`&sub=${encodeURIComponent(m.subcategoryId)}`:""),items:[]});
    groups.get(key)!.items.push(m);
  }
  return <div className="space-y-5" data-testid="directory-brand-detail">
    <Crumbs items={[{label:t("ctlg.title"),href:"/catalog"},{label:t("ctlg.directory.title"),href:"/catalog/brands"},{label:brand.name}]}/>
    <div className="flex flex-wrap items-center gap-2"><h1 className="flex flex-1 items-center gap-2 text-xl font-semibold tracking-tight"><Tag className="size-5 text-muted-foreground"/>{brand.name}</h1><span className="text-sm text-muted-foreground">{t("ctlg.brands.counts",{models:models.length})}</span><Link href="/catalog" className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted">{t("ctlg.directory.browse")}</Link></div>
    {models.length>0&&<div className="relative w-full sm:w-80"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input className="pl-9" value={q} onChange={e=>setQ(e.target.value)} placeholder={t("ctlg.filters.search")} aria-label={t("ctlg.filters.search")}/></div>}
    {[...groups.values()].map(group=><section key={group.href} className="space-y-2">
      <Link href={group.href} className="flex items-center gap-2 text-sm font-semibold hover:underline"><Folder className="size-4 text-muted-foreground"/>{group.path}<span className="font-normal text-muted-foreground">({group.items.length})</span></Link>
      <ul className={GRID}>{group.items.map(m=><NavCard key={m.id} href={`/catalog?style=${encodeURIComponent(m.id)}`} title={<span>{m.code&&<span className="block font-mono text-xs text-muted-foreground">{m.code}</span>}{m.name}</span>} testId={`directory-model-${m.id}`}><span className="text-xs text-muted-foreground">{t("ctlg.allModels.colorsCount",{count:m.colorCount})}</span></NavCard>)}</ul>
    </section>)}
    {filtered.length===0&&<div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{models.length?t("ctlg.allModels.noResults"):t("ctlg.directory.emptyModels")}</div>}
  </div>;
}
