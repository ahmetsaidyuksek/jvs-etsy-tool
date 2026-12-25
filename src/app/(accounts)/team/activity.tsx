"use client";

import {useTransition} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/button";
import {teamActivity} from "@/lib/i18n/dictionaries/team-activity";
import {label,labels,permissionName} from "@/lib/team/labels";
import {permissions} from "@/lib/team/permissions";
import type {ActivityPage} from "@/lib/team/activity";
import type {Dashboard} from "@/lib/team/dashboard";
import {card,field} from "./editors";

type Props={page:ActivityPage;locale:keyof typeof labels;shops:Dashboard["shops"];manage:string|null};

export function Activity({page,locale,shops,manage}:Props) {
  const router=useRouter();
  const [pending,start]=useTransition();
  const d=labels[locale];
  const t=teamActivity[locale];
  const current=page.invalid ? undefined : page.filters;
  const shopNames=new Map(shops.map(shop=>[shop.id,shop.name]));
  const timestamp=new Intl.DateTimeFormat(locale,{timeZone:"UTC",dateStyle:"medium",timeStyle:"medium"});
  function actionName(action:string) {
    const permission=permissions.find(p=>p===action);
    if(permission) return permissionName(d,permission);
    if(action==="open")return t.open;
    if(action==="deleteRole")return d.deleteRole;
    if(action==="assign")return d.changeRole;
    if(action==="review")return d.reviewEvent;
    return label(d,action);
  }
  function navigate(params:URLSearchParams){
    const target=new URL(window.location.href);
    target.searchParams.set("tab","activity");
    if(manage)target.searchParams.set("manage",manage);
    else target.searchParams.delete("manage");
    for(const name of ["action","actor","shop","result","from","to","page"]){
      const value=params.get(name);
      if(value)target.searchParams.set(name,value);
      else target.searchParams.delete(name);
    }
    start(()=>router.push(target.pathname+target.search,{scroll:false}));
  }
  function goTo(number:number){
    if(!current)return;
    const query=new URLSearchParams(current);
    query.set("page",String(number));
    navigate(query);
  }
  const fields=[
    {name:"actor",title:t.actor,choices:[...page.actors.map(a=>[a.id,a.email]),["~other",t.other]]},
    {name:"action",title:t.action,choices:page.actions.map(action=>[action,actionName(action)])},
    {name:"shop",title:t.shop,choices:[...shops.map(s=>[s.id,s.name+(s.archived?" · "+d.inactive:"")]),["~none",t.unscoped]]},
    {name:"result",title:t.result,choices:page.results.map(result=>[result,label(d,result)])},
  ] as const;
  return <section className={card} aria-busy={pending}>
    <h2 className="text-base font-semibold">{d.activity}</h2>
    <form key={JSON.stringify(current)} className="space-y-4" onSubmit={event=>{
      event.preventDefault();
      const values=new FormData(event.currentTarget);
      const params=new URLSearchParams();
      values.forEach((value,key)=>params.set(key,String(value)));
      navigate(params);
    }}>
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {fields.filter(f=>!manage || f.name!=="shop").map(({name,title,choices})=><label key={name} className="grid min-w-0 gap-1">
          {title}
          <select name={name} defaultValue={current?.[name]??""} className={field}>
            <option value="">{d.all}</option>
            {choices.map(([value,text])=><option key={value} value={value}>{text}</option>)}
          </select>
        </label>)}
        {(["from","to"] as const).map(name=><label key={name} className="grid min-w-0 gap-1">
          {t[name]}
          <input className={field} name={name} type="date" defaultValue={current?.[name]??""}/>
        </label>)}
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
          <Button type="submit">{t.filter}</Button>
          <Button type="button" variant="outline" onClick={e=>{
            e.currentTarget.form?.reset();
            navigate(new URLSearchParams());
          }}>{t.clear}</Button>
        </div>
      </fieldset>
    </form>
    {page.invalid ? <p role="alert" className="text-destructive">{t.invalid}</p> : <>
      <p role="status" className="text-muted-foreground">
        {pending ? d.loading : page.total ? (page.skip+1)+"–"+(page.skip+page.events.length)+" / "+page.total+" "+t.events : t.empty}
      </p>
      {!!page.total && <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr>
            {[t.time,t.actor,t.action,t.target,t.shop,t.result].map(title=><th className="px-2 py-3 font-medium" key={title} scope="col">{title}</th>)}
          </tr></thead>
          <tbody>{page.events.map(event=><tr key={event.id} className="border-t">
            <td className="whitespace-nowrap px-2 py-3 text-xs tabular-nums"><time dateTime={event.createdAt}>{timestamp.format(new Date(event.createdAt))}</time></td>
            <td className="px-2 py-3 break-all">{event.actor}</td>
            <td className="px-2 py-3 font-medium">{actionName(event.action)}</td>
            <td className="px-2 py-3 break-words">{event.target==="assigned" ? t.member : event.target}</td>
            <td className="px-2 py-3">{event.shopRecordId ? shopNames.get(event.shopRecordId)??t.removed : t.unscoped}</td>
            <td className="px-2 py-3">{label(d,event.result)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {page.pages>1 && <nav aria-label={d.activity} className="flex flex-wrap items-center justify-end gap-3">
        <Button size="sm" variant="outline" disabled={pending || page.page<=1} onClick={()=>goTo(page.page-1)}>{t.previous}</Button>
        <span className="tabular-nums">{t.page} {page.page} {t.of} {page.pages}</span>
        <Button size="sm" variant="outline" disabled={pending || page.page>=page.pages} onClick={()=>goTo(page.page+1)}>{t.next}</Button>
      </nav>}
    </>}
  </section>;
}
