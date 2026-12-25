import {Presence} from "@/components/presence";
import { Expenses } from "./expenses";
import { assignedReports } from "@/lib/i18n/dictionaries/assigned-reports";
import { assignedReport, reportWorkspaces, type ReportParams } from "@/lib/team/reports";
import { ReportNav, Reports } from "./reports";
import { Market } from "./market";
import { Resources } from "./resources";
import { Files } from "./files";
import { Generate } from "./generate";
import { assignedResources } from "@/lib/i18n/dictionaries/assigned-resources";
import { shopLibrary } from "@/lib/i18n/dictionaries/shop-library";
import { getLocale } from "@/lib/i18n/server";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { assignedShops, changeAssigned, memberView } from "@/lib/team/access";
import { requireAccountSession,requireOwnerWorkspaceSession } from "@/lib/auth";
import { labels,permissionName } from "@/lib/team/labels";
import type { Permission } from "@/lib/team/permissions";

type Params=Promise<ReportParams & {shop?:string;result?:string;generate?:string;directory?:string;page?:string;q?:string}>;
async function update(form:FormData) {
  "use server";
  const session=await requireOwnerWorkspaceSession();
  const id=String(form.get("shop"));
  const ok=await changeAssigned(session,id,form).catch(()=>false);
  revalidatePath("/assigned");
  redirect("/assigned?shop="+encodeURIComponent(id)+"&result="+(ok?"saved":"blocked"));
}
const input="rounded-md border bg-background px-3 py-2 min-w-0 text-sm";
const card="rounded-xl border bg-card p-5 space-y-3";
const money=(cents:number,code:string)=>code+" "+(cents/100).toFixed(2);
async function Assigned({params}:{params:Params}){
  const locale=await getLocale(),d=shopLibrary[locale];
  const session=await requireAccountSession();
  const query=await params;
  const {shop,result,generate}=query;
  const shops=await assignedShops(session);
  const reporting = query.report !== undefined || query.group !== undefined;
  const workspaces = reportWorkspaces(shops);
  const report = reporting ? await assignedReport(session, query) : null;
  const id=reporting ? "" : shop??shops[0]?.shopRecordId;
  const search=typeof query.q==="string"?query.q.trim().slice(0,100):"";
  const matches=search?shops.filter(s=>(s.workspace+" "+s.name).toLowerCase().includes(search.toLowerCase())):shops;
  const requested=Number(query.directory);
  const offset=Number.isSafeInteger(requested)&&requested>0&&matches.length?(Math.min(requested,Math.ceil(matches.length/60))-1)*60:0;
  const directoryLink=(n:number)=>"/assigned?"+new URLSearchParams({directory:String(n),q:search,shop:id??""});
  const data=id?await memberView(session,id):null;
  const view=data&&"listings" in data?data:null;
  const can=(key:Permission)=>!!view?.access.keys.includes(key);
  function action(key:Permission,label:string,record=""){
    return <><input type="hidden" name="action" value={key}/><input type="hidden" name="record" value={record}/><input type="hidden" name="shop" value={id}/><button className="rounded-md px-4 py-2 bg-primary text-primary-foreground text-sm">{label}</button></>;
  }
  return <div className="mx-auto max-w-5xl space-y-5 text-sm [&_h2]:text-base [&_h2]:font-semibold [&_form]:flex [&_form]:flex-wrap [&_form]:gap-2">
    <header><h1 className="text-2xl font-semibold">{d.assigned}</h1><p className="text-muted-foreground">{d.intro}</p></header>
    {shops.length>60&&<form action="/assigned" method="get" className="items-center">
      <input type="hidden" name="shop" value={id??""}/>
      <input type="search" className={input} key={search} name="q" aria-label={assignedReports[locale].search} placeholder={assignedReports[locale].search} defaultValue={search} maxLength={100}/>
      <button className={input}>{d.search}</button>
      {offset>0&&<Link prefetch={false} className={input} href={directoryLink(offset/60)}>{d.previous}</Link>}
      {offset+60<matches.length&&<Link prefetch={false} className={input} href={directoryLink(offset/60+2)}>{d.next}</Link>}
      {!matches.length&&<span>{d.noResults}</span>}
    </form>}
    <nav className="flex flex-wrap gap-2">{matches.slice(offset,offset+60).map(s=><Link prefetch={false} key={s.shopRecordId} className={input+(s.shopRecordId===id?" ring-2 ring-primary":"")} href={"/assigned?shop="+encodeURIComponent(s.shopRecordId)}>{s.workspace} · {s.name}</Link>)}</nav>
    <ReportNav locale={locale} workspaces={workspaces} current={report?.workspaceId}/>
    {reporting && <Reports data={report} locale={locale} requested={Number(query.page)}/>}
    {!reporting && result&&<p role="status">{result==="partial"?assignedResources[locale].partial:result==="saved"?"Changes saved.":"Could not save. Check your access, required fields, unique names and draft attachments."}</p>}
    {reporting ? null : !view?<p className={card}>{d.denied}</p>:<>
    <Presence shop={id}/><section className={card}><h2>{view.access.name}{view.access.roleName && " · "+view.access.roleName}</h2>
    {view.access.isAdmin&&<Link className="inline-block underline underline-offset-4" href={"/team?manage="+encodeURIComponent(id)}>{labels[locale].title}</Link>}<p>{view.access.workspace} · {view.access.expiresAt?"Until "+view.access.expiresAt.toISOString().slice(0,10):"No end date"}</p>
    <details><summary className="cursor-pointer">{d.permissions}</summary>{view.access.keys.map(k=><p key={k}>{permissionName(labels[locale],k)}</p>)}</details></section>
    {can("sales.expenses")&&<Expenses session={session} id={id}/>}
    {can("profiles.generate")&&<Generate session={session} id={id} cover={can("mockups.view")} result={generate}/>}
    <Market session={session} id={id} keys={view.access.keys}/>
    {view.access.keys.some(k=>k.startsWith("sales."))&&<section className={card}><h2>{d.sales}</h2>
    {view.count!==null&&<p>{view.count} orders</p>}
    {view.summary?.map(s=><p key={s.currency}>Paid less refunds · {money((s._sum.totalCents??0)-(s._sum.refundCents??0),s.currency)}</p>)}
    {view.finances?.map(c=><p key={c.from+c.to+c.currency}>{c.from} — {c.to} · Expenses {money(c.cost,c.currency)}{c.profit!==null&&" · Net "+money(c.profit,c.currency)}</p>)}
    {can("sales.export")&&<a className="underline" href={"/api/assigned/export?shop="+encodeURIComponent(id)}>{d.export}</a>}
    {view.orders.map(o=><p key={o.id}>{o.createdAt.toISOString().slice(0,10)} · {o.id} · {o.status} {can("sales.revenue")&&money(o.totalCents,o.currency)}</p>)}</section>}
    {can("listings.view")&&<section className={card}><h2>{d.listings}</h2>
    {can("listings.create")&&<form action={update}><input className={input} required maxLength={140} name="name" placeholder="Listing title"/>
    {can("profiles.use")&&<select className={input} name="profile" required={!can("listings.price")}><option value="">Use a profile for price and description</option>{view.profiles?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
    {can("listings.price")&&<input name="price" className={input} type="number" min="1" placeholder="Price in cents"/>}{action("listings.create",d.draft)}</form>}
    {view.listings?.map(l=><details key={l.id} className="rounded-lg border p-3 space-y-2"><summary className="cursor-pointer">{l.title} · {l.state} {can("listings.price")&&money(l.price,l.currencyCode)}</summary><p>{l.description}</p>
    {l.origin==="app"&&l.state==="draft"&&!l.etsyListingId&&<>
    {can("listings.edit")&&<form action={update}><input className={input} name="name" defaultValue={l.title} required maxLength={140}/><textarea className={input+" grow"} name="description" defaultValue={l.description}/>{action("listings.edit",d.save,l.id)}</form>}
    {can("listings.price")&&<form action={update}><input className={input} aria-label="Price in cents" required name="price" type="number" min="1" defaultValue={l.price}/>{action("listings.price",d.price,l.id)}</form>}
    {can("listings.delete")&&<form action={update}>{action("listings.delete",d.trash,l.id)}</form>}</>}</details>)}</section>}
    {can("sections.view")&&<section className={card}><h2>{d.sections}</h2>{view.sections?.map(s=>s.title).join(" · ")||(view.sections?"No sections":"No saved snapshot")}</section>}
    {can("designs.view")&&<section className={card}><h2>{d.designs}</h2>
    {can("designs.folder")&&<form action={update}><input required className={input} name="name" placeholder="Folder name"/><input required className={input} name="code" placeholder="Unique SKU prefix"/>{action("designs.folder",d.folder)}</form>}
    {view.folders?.map(f=><details key={f.id}><summary className="cursor-pointer">{f.name} · {f.code}</summary><p>{f.skus.map(s=>s.code+" ("+s.status+")").join(", ")}</p>{can("designs.edit")&&f.homeShopId===id&&<form action={update}><input className={input} name="tags" required placeholder="New tags, comma separated"/>{action("designs.edit",d.tags,f.id)}</form>}</details>)}</section>}
    {(can("profiles.use")||can("profiles.create"))&&<section className={card}><h2>{d.profiles}</h2>{view.profiles?.map(p=>p.name).join(" · ")}
    {can("profiles.create")&&<form action={update}><input name="name" className={input} placeholder="Profile name" required/><input name="price" className={input} required type="number" min="1" placeholder="Price in cents"/>{action("profiles.create",d.inactive)}</form>}</section>}
    {can("mockups.view")&&<section className={card}><h2>{d.templates}</h2>{view.templates?.map(m=>m.viewLabel||m.fileName).join(" · ")}</section>}
    {can("resources.use")&&<section className={card}><h2>{d.models}</h2>{view.resources?.map(m=>m.name+" "+m.code).join(" · ")}</section>}
    <Files session={session} id={id} keys={view.access.keys}/>
    <Resources session={session} id={id} keys={view.access.keys}/>
    {can("settings.view")&&!can("settings.edit")&&<section className={card}><h2>{d.defaults}</h2>{view.settings?.map(s=><p key={s.key}>{s.key.replaceAll("_"," ")} · {s.value}</p>)}</section>}
    {(can("activity.shop")||can("activity.own"))&&<section className={card}><h2>{d.activity}</h2>{view.events?.map((e,i)=><p key={i}>{e.createdAt.toISOString().slice(0,16)} · {e.action} · {e.result}</p>)}</section>}
    </>}
  </div>;
}
export default function Page({searchParams}:{searchParams:Params}){return <Suspense fallback={<p>Loading assigned shops…</p>}><Assigned params={searchParams}/></Suspense>}
