"use client";
import {useState,useTransition} from "react";
import {ArrowDown,ArrowUp,Folder,GripVertical,Plus,RotateCcw,X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {useLocale} from "@/lib/i18n/client";
import {templateLabels} from "@/lib/i18n/dictionaries/drive-template";
import {fields,move,renderPath,standard,type Field,type Template} from "@/lib/drive/template";
import {saveTemplateDraft} from "./template-action";

type Draft={active:Template;template:Template;revision:string};
export function TemplateDesigner({initial,shop}:{initial:Draft;shop:string}){
  const d=templateLabels[useLocale()];
  const [saved,setSaved]=useState(initial);
  const [items,setItems]=useState(initial.template);
  const [pending,start]=useTransition();
  const [message,setMessage]=useState("");
  const [drag,setDrag]=useState<{field:Field;over:number}|null>(null);
  const changed=JSON.stringify(items)!==JSON.stringify(saved.template);
  const active=JSON.stringify(items)===JSON.stringify(saved.active);
  const unused=fields.filter(f=>!items.some(i=>i.field===f));
  const [sample,setSample]=useState("Designs");
  const example=renderPath(items,{shop_name:shop,file_type:sample,section:sample==="Designs"?"Christmas":null,
    category:"Apparel",product_type:sample==="Designs"?null:"T-Shirt"});
  function change(next:Template){setItems(next);setMessage("");}
  function save(apply:boolean){
    start(async()=>{
      const result=await saveTemplateDraft(items,saved.revision,apply).catch(()=>null);
      if(result==="conflict"){setMessage(d.conflict);return;}
      if(result)setSaved(result);
      setMessage(result?(apply?d.applied:d.saved):d.error);
    });
  }
  const icon="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground enabled:hover:bg-muted disabled:opacity-30";
  return <section data-testid="template-editor" className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <header className="space-y-1">
      <h2 className="font-semibold">{d.title}</h2>
      <p className="text-sm text-muted-foreground">{d.intro}</p>
    </header>
    <fieldset disabled={pending} className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        {!!unused.length&&<div className="flex flex-wrap gap-2" role="group" aria-label={d.fields}>
          {unused.map(f=><button type="button" key={f} data-add={f} onClick={()=>change(move(items,f,items.length))}
            className="inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-xs font-medium hover:bg-muted">
            <Plus className="size-3.5"/>{d[f]}</button>)}
        </div>}
        <ol className="space-y-1">
          {items.map(({field,join},i)=><li key={field} data-token={field}>
            {i>0&&<div className="flex items-center gap-1 py-1 pl-3">
              {[false,true].map(combined=><button key={String(combined)} type="button" aria-pressed={combined===join}
                onClick={()=>change(items.map((v,k)=>k===i?{...v,join:combined}:v))}
                className="rounded-md px-2 py-1 text-xs text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:font-medium aria-pressed:text-primary">
                {combined?"– "+d.joined:"/ "+d.nested}
              </button>)}
            </div>}
            <div className={"flex min-w-0 items-center rounded-lg border py-1 pr-1 "+(drag?.over===i?"border-primary bg-primary/10":"bg-background")}>
              <button type="button" aria-label={d[field]} title={d[field]} className={icon+" touch-none cursor-grab active:cursor-grabbing"}
                onPointerDown={e=>{
                  if(e.button!==0)return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({field,over:i});
                }}
                onPointerMove={e=>{
                  if(drag?.field!==field)return;
                  const row=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-token]");
                  const over=items.findIndex(v=>v.field===row?.getAttribute("data-token"));
                  if(over>=0&&over!==drag.over)setDrag({field,over});
                }}
                onPointerUp={()=>{if(drag?.field===field&&drag.over!==i)change(move(items,field,drag.over));setDrag(null);}}
                onPointerCancel={()=>setDrag(null)} onLostPointerCapture={()=>setDrag(null)}>
                <GripVertical className="size-4"/>
              </button>
              <code className="min-w-0 flex-1 break-all text-xs sm:text-sm">{"{"+field+"}"}</code>
              {[-1,1].map(step=><button key={step} type="button" aria-label={(step<0?d.up:d.down)+" · "+d[field]} className={icon}
                disabled={!items[i+step]} onClick={()=>change(move(items,field,i+step))}>
                {step<0?<ArrowUp className="size-4"/>:<ArrowDown className="size-4"/>}
              </button>)}
              <button type="button" className={icon} disabled={field==="shop_name"} title={field==="shop_name"?d.required:d.remove}
                aria-label={d.remove+" · "+d[field]} onClick={()=>change(items.filter(v=>v.field!==field).map((v,n)=>({...v,join:n>0&&v.join})))}>
                <X className="size-4"/>
              </button>
            </div>
          </li>)}
        </ol>
      </div>
      <div className="min-w-0 space-y-4 rounded-xl bg-muted/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{d.preview}</h3>
          <select aria-label={d.file_type} value={sample} className="rounded-md border bg-card px-2 py-1 text-sm" onChange={e=>setSample(e.target.value)}>
            {["Designs","Profiles","Mockups"].map(name=><option key={name}>{name}</option>)}
          </select>
        </div>
        <div aria-live="polite" data-testid="template-preview" className="space-y-3 text-sm">
          {["Shops",...example.groups.map(g=>g.name)].map((name,i)=><div key={i} className="flex items-center gap-2" style={{paddingLeft:i*14}}>
            <Folder className="size-4 shrink-0 text-primary"/><span className="break-all">{name}</span>
          </div>)}
          {example.invalid&&<p className="text-destructive">{d.invalid}</p>}
          {!!example.missing.length&&<p className="text-xs text-muted-foreground">{d.missing} · {example.missing.map(f=>d[f]).join(", ")}</p>}
        </div>
        <p className="text-xs text-muted-foreground">{d.required}</p>
      </div>
    </fieldset>
    <div className="space-y-1 text-xs text-muted-foreground">
      <p className="break-words text-foreground">{d.live} · {saved.active.map(v=>(v.join?" - ":" / ")+"{"+v.field+"}").join("").slice(3)}</p>
      <p>{d.help}</p>
    </div>
    <footer className="flex flex-wrap items-center gap-3 border-t pt-4">
      <p role="status" className="mr-auto text-sm text-muted-foreground">{message||(!active&&d.draft)}</p>
      <Button variant="ghost" size="sm" disabled={pending} onClick={()=>change(standard)}><RotateCcw/>{d.reset}</Button>
      <Button size="sm" variant="outline" disabled={pending||!changed||example.invalid} onClick={()=>save(false)}>{d.save}</Button>
      <Button size="sm" disabled={pending||active||example.invalid} onClick={()=>save(true)}>{d.apply}</Button>
    </footer>
  </section>;
}
