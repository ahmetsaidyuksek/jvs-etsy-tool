import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ChevronDown, Package, Plus, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/db";
import type { AuthSession } from "@/lib/auth/store";
import { getT } from "@/lib/i18n/server";
import { sharedWork } from "@/lib/i18n/dictionaries/shared-work";
import { shopLibrary } from "@/lib/i18n/dictionaries/shop-library";
import { changeAssigned, type Access } from "@/lib/team/access";
import { readAssigned } from "@/lib/team/delegate";
import { requireSharedSession } from "@/lib/team/selection";
import { Generate } from "./generate";

type Action="listings.create"|"listings.edit"|"listings.price"|"listings.delete";
async function submit(id:string,action:Action,record:string,form:FormData){
  "use server";
  const session=await requireSharedSession(id);
  form.set("action",action);
  form.set("record",record);
  const ok=(action!=="listings.delete" || form.get("confirm")==="yes") &&
    await changeAssigned(session,id,form).catch(()=>false);
  revalidatePath("/listings");
  redirect("/listings?result="+(ok?"saved":"blocked"));
}
const control="min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
const size=30;
type Props={session:AuthSession;access:Access;path:string;query:Record<string,string|string[]|undefined>};

export async function ListingPage({session,access,path,query}:Props){
  const id=access.shopRecordId;
  const {locale,t}=await getT(),d=sharedWork[locale],labels=shopLibrary[locale];
  const can=(k:Access["keys"][number])=>access.keys.includes(k);
  if(path==="/new-product")return <>
    <Link className="text-primary hover:underline" href="/listings">{t("listings.title")}</Link>
    <Generate session={session} id={id} cover={can("mockups.view")}/>
  </>;
  const q=typeof query.q==="string"?query.q.trim().slice(0,140):"";
  const state=typeof query.state==="string"?query.state.slice(0,36):"";
  const requested=Number(query.page);
  const {rows,total,page,states,profiles,price}=await readAssigned(session,id,"listings.view",async current=>{
    const price=current.keys.includes("listings.price");
    const where={state:state||undefined,...(q?{OR:[{title:{contains:q}},{sku:{contains:q}}]}:{})};
    const [total,states,profiles]=await Promise.all([
      prisma.listing.count({where}),
      prisma.listing.findMany({distinct:["state"],select:{state:true},orderBy:{state:"asc"}}),
      current.keys.includes("profiles.use") && current.keys.includes("listings.create")
        ? prisma.listingProfile.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:"asc"}}):[],
    ]);
    const page=Number.isSafeInteger(requested)&&requested>0?Math.min(requested,Math.ceil(total/size)||1):1;
    const rows=await prisma.listing.findMany({where,orderBy:[{updatedAt:"desc"},{id:"asc"}],skip:(page-1)*size,take:size,
      select:{id:true,title:true,sku:true,state:true,description:true,origin:true,etsyListingId:true,price,currencyCode:price}});
    return {total,states,rows,profiles,page,price};
  });
  const href=(n:number)=>"/listings?"+new URLSearchParams({page:String(n),q,state});
  const create=can("listings.create");
  const result=typeof query.generate==="string"?query.generate:undefined;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <form action="/listings" method="get" className="flex flex-wrap items-center gap-2">
        <input type="search" className={control} name="q" maxLength={140} placeholder={d.search} aria-label={d.search} defaultValue={q}/>
        <select name="state" className={control} aria-label={d.filter} defaultValue={state}>
          <option value="">{d.all}</option>{states.map(s=><option key={s.state} value={s.state}>{s.state}</option>)}
        </select>
        <button className={buttonVariants({variant:"outline"})}><Search/>{d.filter}</button>
        {(q||state)&&<Link className="text-primary hover:underline" href="/listings">{d.clear}</Link>}
      </form>
      {can("profiles.generate")&&<Link href="/new-product" className={buttonVariants()}><Plus/>{t("listings.newProduct")}</Link>}
    </div>
    {result&&can("profiles.generate")&&<Generate session={session} id={id} result={result} cover={can("mockups.view")}/>}
    {create&&<details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer font-medium">{labels.draft}</summary>
      <form className="mt-4 flex flex-wrap items-center gap-3" action={submit.bind(null,id,"listings.create","")}>
        <input className={control+" grow"} name="name" required maxLength={140} placeholder={d.title} aria-label={d.title}/>
        {!!profiles.length&&<select className={control+" max-w-full"} name="profile" aria-label={d.profile}><option value="">{d.profile}</option>
          {profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        {price&&<input name="price" className={control} type="number" min="1" placeholder={d.price} aria-label={d.price}/>}
        <button className={buttonVariants()}>{labels.draft}</button>
      </form>
    </details>}
    <div className="divide-y rounded-xl border bg-card">
      {!rows.length&&<div className="grid justify-items-center gap-3 p-12 text-muted-foreground"><Package/>{d.empty}</div>}
      {rows.map(l=>{
        const editable=l.origin==="app" && l.state==="draft" && !l.etsyListingId;
        return <details key={l.id} className="group">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4 hover:bg-muted/40">
            <Package className="size-5 text-muted-foreground"/><div className="min-w-0 flex-1">
              <p className="break-words font-medium">{l.title}</p>{l.sku&&<span className="text-xs text-muted-foreground">{l.sku}</span>}
            </div>
            {price&&<span className="tabular-nums">{l.currencyCode} {(l.price/100).toFixed(2)}</span>}
            <Badge variant="secondary">{l.state}</Badge><ChevronDown className="size-4 group-open:rotate-180"/>
          </summary>
          <div className="space-y-4 border-t bg-muted/20 p-4">
            {editable&&can("listings.edit")?<form className="grid gap-2" action={submit.bind(null,id,"listings.edit",l.id)}>
              <label className="grid gap-1">{d.title}<input className={control} name="name" defaultValue={l.title} required maxLength={140}/></label>
              <label className="grid gap-1">{d.description}<textarea className={control} name="description" defaultValue={l.description} rows={5}/></label>
              <button className={buttonVariants({className:"justify-self-start"})}>{labels.save}</button>
            </form>:<p className="whitespace-pre-wrap break-words">{l.description}</p>}
            {editable&&price&&<form className="flex flex-wrap items-center gap-2" action={submit.bind(null,id,"listings.price",l.id)}>
              <input className={control} name="price" aria-label={d.price} type="number" min="1" required defaultValue={l.price}/>
              <button className={buttonVariants({variant:"outline"})}>{labels.price}</button>
            </form>}
            {editable&&can("listings.delete")&&<form className="flex flex-wrap items-center gap-3" action={submit.bind(null,id,"listings.delete",l.id)}>
              <label className="flex items-center gap-2"><input required name="confirm" type="checkbox" value="yes"/>{d.remove}</label>
              <button className={buttonVariants({variant:"destructive"})}>{labels.trash}</button>
            </form>}
          </div>
        </details>;
      })}
    </div>
    {!!total&&<nav className="flex items-center justify-end gap-3">
      {page>1&&<Link className={buttonVariants({variant:"outline"})} href={href(page-1)}>{d.previous}</Link>}
      <span>{page} / {Math.ceil(total/size)} · {total}</span>
      {page*size<total&&<Link className={buttonVariants({variant:"outline"})} href={href(page+1)}>{d.next}</Link>}
    </nav>}
  </>;
}
