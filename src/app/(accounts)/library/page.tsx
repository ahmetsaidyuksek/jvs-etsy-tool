import { tagLabels } from "@/lib/i18n/dictionaries/tags";
import { parseRule,policyPrefix } from "@/lib/tag-rules";
import { Review } from "./review";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { accountLabel } from "@/lib/auth/profile";
import type { ReviewItem } from "@/lib/library-review";
import { shopLibrary } from "@/lib/i18n/dictionaries/shop-library";
import { getLocale } from "@/lib/i18n/server";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { platformPrisma as db } from "@/lib/db";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getBusinessScope } from "@/lib/business-scope";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { listShopGroups } from "@/lib/shop-groups";
import { libraryEvidence,libraryRows,manageResource } from "@/lib/resource-library";
import { copyToCurrentShop } from "@/lib/resource-copy";
import type { ResourceKind } from "@/lib/resource-scope";
import { Skeleton } from "@/components/ui/skeleton";

const field="rounded-md border bg-background px-3 py-2 text-sm";
type Params=Promise<{view?:string;q?:string;result?:string;page?:string;group?:string}>;
async function update(form:FormData){
  "use server";
  const session=await requireOwnerWorkspaceSession();
  const kind=String(form.get("kind")) as ResourceKind;
  const resourceId=String(form.get("id")),action=String(form.get("action"));
  const params=new URLSearchParams({view:String(form.get("view")||"all"),q:String(form.get("q")||"").slice(0,100)});
  try{
    const result=action==="copy"?await copyToCurrentShop(kind,resourceId):await manageResource(session,kind,resourceId,action,String(form.get("target")));
    params.set("result",result);
  }catch {params.set("result","blocked");}
  revalidatePath("/","layout");
  redirect("/library?"+params.toString());
}
async function Library({params}:{params:Params}){
  const locale=await getLocale(),d=shopLibrary[locale],tags=tagLabels[locale];
  const names:Record<ResourceKind,string>={Section:d.Section,ListingProfile:d.profiles,LibraryMockup:d.templates,CatalogModel:d.CatalogModel,MockupColor:d.MockupColor,CatalogSupplier:d.CatalogSupplier};
  const messages:Record<string,string>={saved:d.saved,copied:d.copied,partial:d.partial,conflict:d.conflict,drafts:d.drafts,blocked:d.blocked};
  const session=await requireOwnerWorkspaceSession(),{shop,grants}=await getBusinessScope();
  const {workspaceId}=session;
  const [shops,groups,rows,access,usage,p]=await Promise.all([
    listWorkspaceShops(session),listShopGroups(workspaceId),libraryRows(db,workspaceId),
    db.resourceGrant.findMany({where:{workspaceId}}),libraryEvidence(db,workspaceId),params
  ]);
  const targets=new Map([...shops.map(s=>["shop:"+s.id,(s.name||"#"+s.etsyShopId)+(s.archivedAt?" (archived)":"")] as const),
    ...groups.map(g=>["group:"+g.id,tags.tags+" · "+g.name] as const)]);
  const options=Array.from(targets).filter(([key])=>!shops.some(s=>s.archivedAt&&key==="shop:"+s.id));
  const view=p.view==="suppliers"?"CatalogSupplier":p.view??"all";
  const q=(p.q??"").trim().slice(0,100);
  const review=rows.filter(r=>r.home==="").length;
  const list=rows.filter(r=>(view==="all"||r.kind===view||(view==="review"&&r.home===""))&&r.name.toLowerCase().includes(q.toLowerCase()));
  const page=Math.max(1,Math.min(Math.ceil(list.length/30),Number.parseInt(p.page??"1")||1));
  const visible=list.slice((page-1)*30,page*30);
  const items:ReviewItem[]=[];
  const counts=new Map<string,number>();
  let unknown=0;
  if(view==="review")for(const {kind,id} of visible){
    if(kind!=="Section"&&kind!=="ListingProfile"&&kind!=="LibraryMockup")continue;
    items.push({kind,id});
    const evidence=usage.evidence.get(kind+":"+id);
    if(!evidence?.size)unknown++;
    for(const shopId of evidence??[])counts.set(shopId,(counts.get(shopId)??0)+1);
  }
  const url=(n:number)=>"/library?"+new URLSearchParams({view,q,page:String(n)});
  return <div className="mx-auto max-w-5xl space-y-5 text-sm">
    <header><p className="mb-1 text-xs font-medium text-muted-foreground">{ownerLabels[locale].owner} · {accountLabel(session)}</p><h1 className="text-2xl font-semibold tracking-tight">{d.library}</h1><p className="mt-1 text-muted-foreground">{d.info}</p></header>
    {p.result&&Object.hasOwn(messages,p.result)&&<p role="status" className="rounded-lg bg-muted p-3">{messages[p.result]}</p>}
    <Link href="/groups?tab=resources" className="inline-flex rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground">{tags.rules}</Link>
    <div className="grid grid-cols-3 gap-3">{[[d.all,rows.length,"all"],[d.review,review,"review"],[d.links,access.filter(a=>!a.target.startsWith(policyPrefix)||["all","any","every"].includes(parseRule(a.target)?.mode??"")).length,"all"]].map(([label,count,tab])=><Link key={label} href={"/library?view="+tab} className="rounded-xl border p-4 hover:bg-muted"><span className="text-muted-foreground">{label}</span><strong className="mt-2 block text-2xl">{count}</strong></Link>)}</div>
    <form className="flex flex-wrap gap-2"><select className={field} aria-label="Resource type" name="view" defaultValue={view}><option value="all">{d.all}</option><option value="review">{d.review}</option>{Object.entries(names).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select>
    <input aria-label="Search resources" className={field+" grow"} name="q" defaultValue={q} placeholder={d.searchBy}/><button className="rounded-md bg-primary px-4 py-2 text-primary-foreground">{d.search}</button></form>
    <p className="text-muted-foreground">{list.length} results · {shop?"Selected shop: "+(shop.name||shop.etsyShopId):"Select one shop to make copies."} Catalog items are available by default until you select a set for a shop.</p>
    {view==="CatalogSupplier"&&<Link className="underline" href="/catalog">{d.supplier}</Link>}
    {!!items.length&&<Review key={JSON.stringify(items)} items={items} summary={[...counts].map(([id,n])=>[targets.get("shop:"+id)??"—",n])} unknown={unknown} locale={locale}/>}
    <div className="divide-y rounded-xl border bg-card">{visible.map(r=>{
      const key=r.kind+":"+r.id;
      const entries=access.filter(a=>a.kind===r.kind&&a.resourceId===r.id);
      const links=entries.filter(a=>!a.target.startsWith(policyPrefix));
      const policy=parseRule(entries.find(a=>a.target.startsWith(policyPrefix))?.target??"");
      const used=Array.from(usage.evidence.get(key)??[]);
      const drafts=Array.from(usage.drafts.get(key)??[]);
      const fields=<><input type="hidden" name="id" value={r.id}/><input type="hidden" name="kind" value={r.kind}/><input type="hidden" name="view" value={view}/><input type="hidden" name="q" value={q}/></>;
      const eligible=policy&&policy.mode!=="keep"?[]:options.filter(([t])=>t!=="shop:"+r.home&&!links.some(l=>l.target===t));
      return <details key={key} className="group p-4 open:bg-muted/20">
        <summary className="cursor-pointer"><span className="font-medium">{r.name}</span> <span className="text-xs text-muted-foreground"> · {names[r.kind]} · {r.home===null?"Workspace":r.home?targets.get("shop:"+r.home):d.review} · {links.length} links</span>{view==="review"&&!!used.length&&<span className="ml-2 text-xs font-medium">{used.map(id=>targets.get("shop:"+id)).join(", ")}</span>}</summary>
        <div className="mt-4 space-y-3 pl-4">
        {policy && <p>{tags.access} · {tags[policy.mode]} {[...new Set([...policy.labels,...policy.tags])].map(id=>targets.get("group:"+id)).join(", ")}</p>}
        <Link href={"/groups?tab=resources&kind="+r.kind} className="inline-flex text-primary underline">{tags.rules}</Link>
        {!!used.length&&<p>Existing use · {used.map(id=>targets.get("shop:"+id)).join(", ")}</p>}
        {drafts.map(([id,titles])=><p key={id}>Drafts in {targets.get("shop:"+id)} · {titles.join(", ")}</p>)}
        {r.home===""&&<form className="flex flex-wrap items-center gap-2" action={update}>{fields}
          <select className={field} required name="target" aria-label="Choose owner" defaultValue=""><option value="">{d.selectOwner}</option>{options.filter(([t])=>t.startsWith("shop:")&&(!used.length||used.includes(t.slice(5)))).map(([t,n])=><option key={t} value={t}>{n}</option>)}</select>
          <button className={field} name="action" value="assign">{d.assign}</button></form>}
        {links.map(l=><form className="flex flex-wrap items-center gap-2" key={l.id} action={update}>{fields}<input type="hidden" name="target" value={l.target}/><span>{targets.get(l.target)}</span>
          <button className="text-destructive underline" name="action" value="remove">{d.remove}</button></form>)}
        {!!eligible.length&&<form className="flex flex-wrap items-center gap-2" action={update}>{fields}
          <select className={field} required name="target" aria-label="Choose destination" defaultValue=""><option value="">{d.choose}</option>{eligible.map(([t,n])=><option key={t} value={t}>{n}</option>)}</select>
          <button className="rounded-md bg-primary px-3 py-2 text-primary-foreground" name="action" value="share">{d.share}</button></form>}
        {shop&&r.home!==null&&grants?.[r.kind]?.includes(r.id)&&<form action={update}>{fields}<button name="action" value="copy" className={field}>Copy to {shop.name||shop.etsyShopId}</button>
          <p className="mt-1 text-xs text-muted-foreground">Copies ready files in Drive. Profiles keep links to available templates. Review shop settings before use.</p></form>}
        </div></details>;
    })}{!list.length&&<p className="p-6 text-muted-foreground">{d.noResults}</p>}</div>
    <div className="flex justify-between">{page>1&&<Link href={url(page-1)}>{d.previous}</Link>}{page*30<list.length&&<Link href={url(page+1)}>{d.next}</Link>}</div>
  </div>;
}
export default function Page({searchParams}:{searchParams:Params}){
  return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Library params={searchParams}/></Suspense>;
}
