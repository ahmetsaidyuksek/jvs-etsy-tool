"use client";
import {useActionState,useState} from "react";
import {Search,Tags} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {useLocale} from "@/lib/i18n/client";
import {tagLabels} from "@/lib/i18n/dictionaries/tags";
import {shopLibrary} from "@/lib/i18n/dictionaries/shop-library";
import {sharedWork} from "@/lib/i18n/dictionaries/shared-work";
import {searchKey} from "@/lib/shop-directory";
import type {TagState} from "@/lib/tag-editor";
import {tagIndex,matches,type Rule} from "@/lib/tag-rules";
import {saveResourceTags} from "./actions";

const field="h-9 min-w-0 max-w-full rounded-lg border bg-background px-2 text-sm";
const check="size-4 shrink-0 accent-primary";
function toggle(ids:string[],id:string){return ids.includes(id)?ids.filter(key=>key!==id):[...ids,id];}

export function ResourceTags({data,kind,initialTag}:{data:TagState;kind?:string;initialTag?:string}){
  const locale=useLocale(),d=tagLabels[locale],l=shopLibrary[locale],nav=sharedWork[locale];
  const kinds:Record<string,string>={Section:l.Section,SkuDesign:l.designs,SkuFile:d.file,ListingProfile:l.profiles,
    LibraryMockup:l.templates,CatalogModel:l.CatalogModel,CatalogSupplier:l.CatalogSupplier,MockupColor:l.MockupColor};
  const [type,setType]=useState(kind && Object.hasOwn(kinds,kind)?kind:"");
  const [tag,setTag]=useState(initialTag??"");
  const [term,setTerm]=useState("");
  const [page,setPage]=useState(0);
  const [selection,setSelection]=useState<string[]>([]);
  const [tags,setTags]=useState<string[]>([]);
  const [operation,setOperation]=useState("add");
  const [mode,setMode]=useState<Rule["mode"]>("private");
  const [result,submit,pending]=useActionState(saveResourceTags,null);
  const [saved,setSaved]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const names=new Map(data.tags.map(t=>[t.id,t.name]));
  const shops=new Map(data.shops.map(s=>[s.id,s.name]));
  const q=searchKey(term.trim());
  const items=data.rows.filter(r=>(!type||type===r.kind)&&(!tag||r.rule.labels.includes(tag)||r.rule.tags.includes(tag)||r.links.includes("group:"+tag))
    && (!q||searchKey(r.name+" "+(shops.get(r.home??"")??"")).includes(q)));
  const visible=items.slice(page*25,page*25+25);
  const chosen=new Set(selection);
  const sharing=operation==="share",needsTags=!sharing||mode==="any"||mode==="every";
  const byShop=tagIndex(data.tags);
  const preview=data.shops.filter(s=>matches({tags,labels:[],mode},byShop.get(s.id)??new Set()));
  function clean(){setConfirmed(false);setSaved(false);}
  function changeFilter(){clean();setPage(0);setSelection([]);}
  const message=saved&&!pending?result:null;
  return <div className="space-y-4 text-sm">
    <p className="text-muted-foreground">{d.help}</p>
    <div className="flex flex-wrap gap-2">
      <label className="relative min-w-44 flex-1"><Search className="absolute top-2.5 left-3 size-4 text-muted-foreground"/>
        <Input className="pl-9" type="search" aria-label={d.search} placeholder={d.search} value={term} onChange={e=>{changeFilter();setTerm(e.target.value)}}/></label>
      <select aria-label={l.all} className={field} value={type} onChange={e=>{changeFilter();setType(e.target.value)}}>
        <option value="">{l.all}</option>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
      <select aria-label={d.filter} className={field} value={tag} onChange={e=>{changeFilter();setTag(e.target.value)}}>
        <option value="">{d.filter}</option>{data.tags.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2">
          <label className="flex items-center gap-3">
            <input className={check} type="checkbox" checked={!!visible.length&&visible.every(r=>chosen.has(r.key))}
              onChange={e=>{clean();setSelection(e.target.checked?[...new Set([...selection,...visible.map(r=>r.key)])]:selection.filter(k=>!visible.some(r=>r.key===k)))}}/>
            {d.selectPage}</label><span className="text-xs text-muted-foreground">{items.length} · {d.selected} {selection.length}</span>
        </div>
        {!items.length && <p className="p-5">{l.noResults}</p>}
        <div className="divide-y">{visible.map(item=>{
          const rule=item.rule;
          const audience=item.inherited?d.inherited:rule.mode!=="keep"?d[rule.mode]+(rule.tags.length?" · "+rule.tags.map(id=>names.get(id)).join(", "):""):
            item.links.length?d.keep+" ("+item.links.length+")":item.home===null?d.catalogDefault:d.private;
          return <label key={item.key} className="flex cursor-pointer items-start gap-3 p-4 hover:bg-muted/40 has-checked:bg-primary/5">
            <input className={check+" mt-1"} type="checkbox" checked={chosen.has(item.key)} aria-label={item.name}
              onChange={()=>{clean();setSelection(toggle(selection,item.key))}}/>
            <span className="grid min-w-0 flex-1 gap-1">
              <span className="truncate font-semibold" title={item.name}>{item.name}</span>
              <span className="text-xs text-muted-foreground">{kinds[item.kind]} · {shops.get(item.home??"")??d.owner}</span>
              {!!rule.labels.length && <span className="flex flex-wrap gap-1">{rule.labels.map(id=><span key={id} className="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs text-primary">{names.get(id)}</span>)}</span>}
              <span className="break-words text-xs">{d.access} · {audience}</span>
            </span>
          </label>;
        })}</div>
        {items.length>25 && <div className="flex items-center justify-between border-t p-3">
          <Button variant="outline" disabled={!page} onClick={()=>setPage(page-1)}>{nav.previous}</Button>
          {page+1} / {Math.ceil(items.length/25)}
          <Button variant="outline" disabled={(page+1)*25>=items.length} onClick={()=>setPage(page+1)}>{nav.next}</Button>
        </div>}
      </section>
      <form action={submit} className="space-y-4 rounded-xl border bg-card p-4 lg:sticky lg:top-20" onChange={clean}
        onSubmit={()=>{setSaved(true);setConfirmed(false)}}>
        <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><Tags className="size-4"/>{d.selected} · {selection.length}</h2>
          <button className="text-xs underline" type="button" onClick={()=>{clean();setSelection([]);setTags([])}}>{d.clear}</button></div>
        <input type="hidden" name="revision" value={data.revision}/>
        {selection.map(key=><input key={key} type="hidden" name="item" value={key}/>)}
        <select className={field+" w-full"} aria-label={d.labels} name="operation" value={operation} onChange={e=>{setOperation(e.target.value);setTags([])}}>
          <option value="add">{d.add}</option><option value="remove">{d.remove}</option><option value="share">{d.share}</option>
        </select>
        {sharing?<select className={field+" w-full"} aria-label={d.access} name="mode" value={mode} onChange={e=>{setMode(e.target.value as Rule["mode"]);setTags([])}}>
          {(["private","any","every","all"] as const).map(k=><option key={k} value={k}>{d[k]}</option>)}
        </select>:<input type="hidden" name="mode" value="keep"/>}
        {needsTags && <div className="flex max-h-52 flex-wrap gap-1.5 overflow-auto py-1">
          {!data.tags.length && <p>{d.empty}</p>}
          {data.tags.map(t=><label key={t.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs has-checked:border-primary has-checked:bg-primary/10">
            <input className="accent-primary" type="checkbox" name="tag" value={t.id} checked={tags.includes(t.id)}
              onChange={()=>setTags(toggle(tags,t.id))}/>{t.name}</label>)}
        </div>}
        {sharing && <>
          <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-xs">
            <p className="font-semibold">{d.preview} · {preview.length}</p>
            <p className="max-h-24 overflow-auto break-words">{preview.map(s=>s.name).join(", ") || (mode==="private"?d.defaultHint:d.noMatch)}</p>
          </div>
          <p className="text-xs text-muted-foreground">{d.folderHint}</p>
          <label className="flex gap-2 text-xs"><input name="confirm" type="checkbox" value="yes" className={check} checked={confirmed}
            onChange={e=>{e.stopPropagation();setConfirmed(e.currentTarget.checked);setSaved(false)}}/>{d.confirm}</label>
        </>}
        {selection.length>100 && <p role="alert">{d.limit}</p>}
        <Button className="w-full" type="submit" busy={pending} disabled={!selection.length||selection.length>100||(needsTags&&(!tags.length||tags.length>64))||(sharing&&!confirmed)}>{d.apply}</Button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </form>
    </div>
  </div>;
}
