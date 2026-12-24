"use client";
import {useEffect,useState} from "react";
import {Plus,Trash2,ChevronLeft,ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {ListTable} from "@/components/ui/list-table";
import {useT} from "@/lib/i18n/client";
import {listSupplierNamesAction} from "@/app/(dashboard)/catalog/actions";
import {combinationCount,combinationKey,flexibleCap,flexibleCombinations,pruneCombinations,suggestedAttributes,type FlexibleSpec,type FlexibleAxis,type FlexibleCombination} from "@/lib/brand-catalog/product-spec";
import {VARIATION_OPTIONS_MAX,VARIATION_VALUE_MAX} from "@/lib/etsy/limits";

export function SupplierEditor({value,onChange}:{value:string[];onChange:(v:string[])=>void}){
  const t=useT();const [names,setNames]=useState<string[]>([]);
  useEffect(()=>{let active=true;void listSupplierNamesAction().then(v=>{if(active)setNames(v)}).catch(()=>{});return()=>{active=false}},[]);
  return <div className="space-y-2 rounded-xl border p-3"><Label>{t("ctlg.flex.suppliers")}</Label><p className="text-xs text-muted-foreground">{t("ctlg.flex.supplierHint")}</p><ListTable value={value} onChange={onChange} max={20} maxLength={80} presets={names} placeholder={t("ctlg.flex.supplierPlaceholder")} testId="model-suppliers"/></div>;
}

export function FlexibleSpecEditor({spec,onChange,category,subcategory,kind}:{spec:FlexibleSpec;onChange:(s:FlexibleSpec)=>void;category:string;subcategory:string;kind:string}){
  const t=useT();
  const [page,setPage]=useState(0);
  const setAxes=(axes:FlexibleAxis[])=>{setPage(0);onChange({...spec,axes,combinations:pruneCombinations(axes,spec.combinations)})};
  const rows=flexibleCombinations(spec.axes);
  const count=combinationCount(spec.axes),cap=flexibleCap(spec.axes.length);
  const current=Math.min(page,Math.max(0,Math.ceil(rows.length/40)-1));
  const rowMap=new Map(spec.combinations.map(r=>[combinationKey(r.keys),r]));
  function patch(keys:string[],change:Partial<FlexibleCombination>){
    const key=combinationKey(keys);const current=rowMap.get(key)??{keys,cost:null,enabled:true};
    const next={...current,...change};
    onChange({...spec,combinations:[...spec.combinations.filter(x=>combinationKey(x.keys)!==key),...(next.cost!==null||!next.enabled?[next]:[])]});
  }
  const patchAttr=(i:number,name:string,value:string)=>onChange({...spec,attributes:spec.attributes.map((a,j)=>j===i?{name,value}:a)});
  const currency=(v:string)=>v.trim()===""?null:Number(v);
  return <div className="space-y-3" data-testid="flexible-model-spec">
    <div className="space-y-2 rounded-xl border p-3">
      <Label>{t("ctlg.flex.attributes")}</Label>
      <p className="text-xs text-muted-foreground">{t("ctlg.flex.attributesHint")}</p>
      <div className="flex flex-wrap gap-1">
        {suggestedAttributes(category,subcategory,kind).map(k=>{const name=t(`ctlg.flex.presets.${k}`);return <Button key={k} type="button" variant="outline" size="xs" disabled={spec.attributes.length>=40||spec.attributes.some(a=>a.name===name)} onClick={()=>onChange({...spec,attributes:[...spec.attributes,{name,value:""}]})}><Plus/>{name}</Button>})}
      </div>
      {spec.attributes.map((a,i)=><div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2">
        <Input aria-label={t("ctlg.flex.attributeName")} placeholder={t("ctlg.flex.attributeName")} maxLength={80} value={a.name} onChange={e=>patchAttr(i,e.target.value,a.value)}/>
        <Input aria-label={t("ctlg.flex.attributeValue")} placeholder={t("ctlg.flex.attributeValue")} maxLength={250} value={a.value} onChange={e=>patchAttr(i,a.name,e.target.value)}/>
        <Button variant="ghost" size="icon" type="button" aria-label={t("ctlg.flex.remove")} onClick={()=>onChange({...spec,attributes:spec.attributes.filter((_,j)=>i!==j)})}><Trash2 className="size-4"/></Button>
      </div>)}
      <Button type="button" size="sm" variant="outline" disabled={spec.attributes.length>=40} onClick={()=>onChange({...spec,attributes:[...spec.attributes,{name:"",value:""}]})}><Plus/>{t("ctlg.flex.addAttribute")}</Button>
    </div>
    <div className="space-y-3 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><Label>{t("ctlg.flex.variations")}</Label><span className="text-xs text-muted-foreground">{spec.axes.length} / 3</span></div>
      <p className="text-xs text-muted-foreground">{t("ctlg.flex.variationsHint")}</p>
      {spec.axes.map((a,i)=><div key={i} className="space-y-2 rounded-lg border p-2">
        <div className="flex items-center gap-2"><Input aria-label={t("ctlg.flex.axisName")} placeholder={t("ctlg.flex.axisName")} value={a.name} maxLength={VARIATION_VALUE_MAX} onChange={e=>setAxes(spec.axes.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/><Button type="button" variant="ghost" size="icon" aria-label={t("ctlg.flex.remove")} onClick={()=>setAxes(spec.axes.filter((_,j)=>i!==j))}><Trash2 className="size-4"/></Button></div>
        <ListTable value={a.values} onChange={values=>setAxes(spec.axes.map((x,j)=>j===i?{...x,values}:x))} max={VARIATION_OPTIONS_MAX} maxLength={VARIATION_VALUE_MAX} placeholder={t("ctlg.flex.optionValue")}/>
      </div>)}
      <Button type="button" variant="outline" size="sm" disabled={spec.axes.length>=3} onClick={()=>setAxes([...spec.axes,{name:"",values:[]}])}><Plus/>{t("ctlg.flex.addAxis")}</Button>
      <div className="space-y-1"><Label>{t("ctlg.flex.baseCost")}</Label><Input className="w-40" type="number" min="0" step="0.01" max="100000" value={spec.baseCost??""} placeholder="USD" onChange={e=>onChange({...spec,baseCost:currency(e.target.value)})}/></div>
      {spec.axes.length>0&&<div className="space-y-2" data-testid="flexible-combinations">
        <div className="flex flex-wrap items-center justify-between gap-1"><Label>{t("ctlg.flex.combinations",{count,cap})}</Label>{count>cap&&<span className="text-xs text-destructive">{t("ctlg.flex.tooMany")}</span>}</div>
        {rows.length>0&&<div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-2 text-left">{t("ctlg.flex.combination")}</th><th className="p-2 text-left">{t("ctlg.flex.available")}</th><th className="p-2 text-left">{t("ctlg.flex.cost")}</th></tr></thead><tbody>{rows.slice(current*40,(current+1)*40).map(keys=>{
          const key=combinationKey(keys),row=rowMap.get(key);return <tr key={key} className="border-t"><td className="p-2">{keys.join(" / ")}</td><td className="p-2"><input type="checkbox" aria-label={keys.join(" / ")+" "+t("ctlg.flex.available")} checked={row?.enabled??true} onChange={e=>patch(keys,{enabled:e.target.checked})}/></td><td className="p-2"><Input className="w-28" type="number" min="0" step="0.01" max="100000" aria-label={keys.join(" / ")+" "+t("ctlg.flex.cost")} value={row?.cost??""} placeholder={spec.baseCost===null?"USD":String(spec.baseCost)} onChange={e=>patch(keys,{cost:currency(e.target.value)})}/></td></tr>})}</tbody></table></div>}
        {rows.length>40&&<div className="flex items-center justify-center gap-2"><Button type="button" size="icon" variant="outline" disabled={current===0} onClick={()=>setPage(current-1)} aria-label={t("ctlg.flex.previous")}><ChevronLeft/></Button><span className="text-xs">{current+1} / {Math.ceil(rows.length/40)}</span><Button type="button" size="icon" variant="outline" disabled={(current+1)*40>=rows.length} onClick={()=>setPage(current+1)} aria-label={t("ctlg.flex.next")}><ChevronRight/></Button></div>}
        <p className="text-xs text-muted-foreground">{t("ctlg.flex.costHint")}</p>
      </div>}
    </div>
  </div>;
}

export function FlexibleSpecSummary({spec,suppliers}:{spec:FlexibleSpec|null;suppliers:string[]}){
 const t=useT();if(!spec&&!suppliers.length)return null;
 return <section className="space-y-3 rounded-xl border bg-card p-4" data-testid="flexible-spec-summary">
  {suppliers.length>0&&<div><h2 className="text-sm font-medium">{t("ctlg.flex.suppliers")}</h2><p className="text-sm text-muted-foreground">{suppliers.join(", ")}</p></div>}
  {spec&&<><h2 className="font-semibold">{t("ctlg.flex.title")}</h2>{spec.attributes.length>0&&<dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr]">{spec.attributes.map(a=><div key={a.name} className="contents"><dt className="text-muted-foreground">{a.name}</dt><dd>{a.value}</dd></div>)}</dl>}
  {spec.axes.map(a=><div key={a.name} className="text-sm"><span className="font-medium">{a.name}: </span>{a.values.join(", ")}</div>)}
  <p className="text-sm text-muted-foreground">{t("ctlg.flex.baseCost")}: {spec.baseCost===null?"—":"$"+spec.baseCost.toFixed(2)}</p>
  <p className="text-sm text-muted-foreground">{t("ctlg.flex.combinations",{count:combinationCount(spec.axes),cap:flexibleCap(spec.axes.length)})} · {t("ctlg.flex.disabled",{count:spec.combinations.filter(c=>!c.enabled).length})}</p>
  </>}
 </section>
}
