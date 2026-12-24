import "server-only";
import Link from "@/components/ui/navigation-link";
import { Store, CircleAlert, Package, ShoppingBag, Settings, ArrowUpRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { INTL_TAGS } from "@/lib/i18n/config";
import type { AuthSession } from "@/lib/auth/store";
import { mapShopView, activeViewShops, fetchListings, fetchReceipts, fetchShopSettings, fetchShopInfo, moneyText, PAGE_SIZE, LIST_STATES, pageOf, stateOf, daysOf, type ShopRecord } from "@/lib/etsy/scoped-shop";

type SearchParams=Record<string,string|string[]|undefined>;
type Props={session:AuthSession;shops:ShopRecord[];selectedId:string|null};
function name(shop:ShopRecord){return shop.name??"#"+shop.etsyShopId;}

async function Frame({selectedId,shops,title,children,subtitle}:{selectedId:string|null;shops:ShopRecord[];title:string;children:React.ReactNode;subtitle:string}){
  const {t}=await getT(),selected=shops.find(s=>s.id===selectedId);
  return <div className="mx-auto w-full max-w-[1600px] space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground"><Store className="size-4"/>{selected?name(selected):t("shops.all")}</div><h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1><p className="mt-1 text-sm text-muted-foreground">{subtitle}</p></div>
      <Button variant="outline" nativeButton={false} render={<Link href="/shops?view=manage"/>}><Store/>{t("shops.manage")}</Button>
    </div>
    {!activeViewShops(shops,selectedId).length?<Card><CardContent className="py-12 text-center space-y-3"><Store className="mx-auto size-8 text-muted-foreground"/><p>{t("shops.firstDescription")}</p><Button nativeButton={false} render={<Link href="/shops?view=manage"/>}>{t("shops.manage")}</Button></CardContent></Card>:children}
  </div>;
}
async function LoadError(){const{t}=await getT();return <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm"><CircleAlert className="size-5 text-destructive"/>{t("shopViews.readError")}</div>;}
function ShopCard({shop,children,extra}:{shop:ShopRecord;children:React.ReactNode;extra?:React.ReactNode}){return <Card><CardHeader><div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Store className="size-5"/></span><div className="min-w-0"><CardTitle className="truncate">{name(shop)}</CardTitle><CardDescription>Etsy #{shop.etsyShopId}</CardDescription></div></div>{extra}</div></CardHeader><CardContent>{children}</CardContent></Card>;}
async function Pager({href,page,count}:{href:string;page:number;count:number|null}){const {t}=await getT();return <div className="flex justify-between gap-3 pt-3 text-sm"><Link aria-disabled={page<=1} href={page<=1?"#":href+"&page="+(page-1)} className={buttonVariants({variant:"outline",size:"sm",className:page<=1?"pointer-events-none opacity-40":""})}>{t("shopViews.prev")}</Link><span className="self-center tabular-nums">{t("shopViews.page")} {page}</span><Link aria-disabled={count===null||page*PAGE_SIZE>=count} href={count!==null&&page*PAGE_SIZE<count?href+"&page="+(page+1):"#"} className={buttonVariants({variant:"outline",size:"sm",className:count===null||page*PAGE_SIZE>=count?"pointer-events-none opacity-40":""})}>{t("shopViews.next")}</Link></div>;}

export async function ScopedListings({session,shops,selectedId,params}:{params:SearchParams}&Props){
  const{t,locale}=await getT(),state=stateOf(params.state),page=pageOf(params.page),active=activeViewShops(shops,selectedId);
  const rows=await mapShopView(session,active,(api,shop)=>fetchListings(api,shop,state,page));
  const states={active:t("shopViews.active"),draft:t("shopViews.draft"),inactive:t("shopViews.inactive"),expired:t("shopViews.expired"),sold_out:t("shopViews.soldOut")};
  const total=rows.every(r=>r.data?.count!=null)?rows.reduce((n,r)=>n+r.data!.count!,0):null;
  return <Frame selectedId={selectedId} shops={shops} title={t("listings.title")} subtitle={t("shopViews.readListings")}>
    <div className="flex flex-wrap items-center gap-2">{LIST_STATES.map(s=><Link key={s} href={"/listings?state="+s} className={buttonVariants({variant:s===state?"default":"outline",size:"sm"})}>{states[s]}</Link>)}<Badge variant="secondary" className="ml-auto">{t("shopViews.total")}: {total??"—"}</Badge></div>
    {rows.map(({shop,data})=><ShopCard key={shop.id} shop={shop} extra={<Badge variant="outline">{data?.count??"—"} {states[state]}</Badge>}>
      {!data?<LoadError/>:!data.rows.length?<p className="py-5 text-center text-sm text-muted-foreground">{t("shopViews.empty")}</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b text-left text-xs uppercase text-muted-foreground"><tr><th className="py-3">{t("shopViews.product")}</th><th className="px-2">{t("shopViews.price")}</th><th className="px-2">{t("shopViews.quantity")}</th><th>{t("shopViews.status")}</th></tr></thead><tbody>{data.rows.map(r=><tr key={r.id} className="border-b last:border-0"><td className="py-3 pr-3"><div className="max-w-xl font-medium">{r.title}</div><span className="text-xs text-muted-foreground">#{r.id}</span></td><td className="px-2 whitespace-nowrap tabular-nums">{moneyText(r.price,INTL_TAGS[locale])}</td><td className="px-2 tabular-nums">{r.quantity??"—"}</td><td><Badge variant="secondary">{states[r.state]??r.state}</Badge></td></tr>)}</tbody></table></div>}
      {data&&<Pager href={"/listings?state="+state} page={page} count={data.count}/>}
    </ShopCard>)}
  </Frame>;
}
export async function ScopedSales({session,shops,selectedId,params}:{params:SearchParams}&Props){
  const{t,locale}=await getT(),days=daysOf(params.days),page=pageOf(params.page),active=activeViewShops(shops,selectedId),rows=await mapShopView(session,active,(api,shop)=>fetchReceipts(api,shop,days,page));
  return <Frame selectedId={selectedId} shops={shops} title={t("nav.items.sales")} subtitle={t("shopViews.readSales")}>
    <div className="flex gap-2">{[7,30,90].map(n=><Link key={n} href={"/sales?days="+n} className={buttonVariants({variant:days===n?"default":"outline",size:"sm"})}>{n} {t("shopViews.days")}</Link>)}</div>
    {rows.map(({shop,data})=><ShopCard key={shop.id} shop={shop} extra={<Badge variant="outline">{data?.count??"—"} {t("shopViews.orders")}</Badge>}>
      {!data?<LoadError/>:!data.rows.length?<p className="py-5 text-center text-sm text-muted-foreground">{t("shopViews.empty")}</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b text-left text-xs uppercase text-muted-foreground"><tr><th className="py-3">{t("shopViews.orders")}</th><th>{t("shopViews.date")}</th><th>{t("shopViews.status")}</th><th>{t("shopViews.orderTotal")}</th><th>{t("shopViews.refunds")}</th></tr></thead><tbody>{data.rows.map(r=><tr key={r.id} className="border-b last:border-0"><td className="py-3 pr-3"><span className="font-medium">#{r.id}</span>{r.items.map((i,k)=><p key={k} className="max-w-xs truncate text-xs text-muted-foreground">{i.quantity} × {i.title}</p>)}</td><td className="whitespace-nowrap pr-3">{r.createdAt?new Intl.DateTimeFormat(INTL_TAGS[locale],{dateStyle:"medium"}).format(new Date(r.createdAt)):"—"}</td><td><Badge variant={r.paid?"default":"secondary"}>{r.paid?t("shopViews.paid"):t("shopViews.unpaid")}</Badge><p className="text-xs text-muted-foreground">{r.status}</p></td><td className="whitespace-nowrap tabular-nums">{moneyText(r.total,INTL_TAGS[locale])}</td><td className="whitespace-nowrap tabular-nums">{moneyText(r.refunds,INTL_TAGS[locale])}</td></tr>)}</tbody></table></div>}
      {data&&<Pager href={"/sales?days="+days} page={page} count={data.count}/>}
    </ShopCard>)}
  </Frame>;
}
export async function ScopedSettings({session,shops,selectedId}:Props){
  const{t}=await getT(),active=activeViewShops(shops,selectedId),rows=await mapShopView(session,active,fetchShopSettings);
  const labels=[t("shopViews.sections"),t("shopViews.shipping"),t("shopViews.returns"),t("shopViews.processing"),t("shopViews.partners")];
  return <Frame selectedId={selectedId} shops={shops} title={t("st.title")} subtitle={t("shopViews.readSettings")}>
    {rows.map(({shop,data})=><ShopCard key={shop.id} shop={shop} extra={<Badge variant="secondary">{data?.info.currency??"—"}</Badge>}>
      {!data?<LoadError/>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data.parts.map((part,i)=><div key={i} className="rounded-xl border p-4"><h3 className="mb-2 font-medium">{labels[i]}</h3>{part===null?<p className="text-xs text-destructive">{t("shopViews.readError")}</p>:part.length?<ul className="max-h-52 space-y-1 overflow-auto text-sm">{part.map(item=><li key={item.id} className="flex items-center justify-between gap-2 border-b py-1 last:border-0"><span>{item.label}</span><span className="text-xs text-muted-foreground">#{item.id}</span></li>)}</ul>:<p className="text-xs text-muted-foreground">{t("shopViews.empty")}</p>}</div>)}</div>}
    </ShopCard>)}
  </Frame>;
}
export async function ScopedOverview({session,shops,selectedId}:Props){
  const{t}=await getT(),active=activeViewShops(shops,selectedId),rows=await mapShopView(session,active,fetchShopInfo);
  return <Frame selectedId={selectedId} shops={shops} title={t("nav.items.home")} subtitle={t("shopViews.overview")}>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map(({shop,data})=><ShopCard shop={shop} key={shop.id}>
      {!data?<LoadError/>:<div className="grid grid-cols-3 gap-2"><div className="rounded-lg bg-muted/50 p-3"><Package className="size-4 text-primary"/><p className="text-xs text-muted-foreground">{t("shopViews.active")}</p><p className="text-xl font-semibold tabular-nums">{data.active??"—"}</p></div><div className="rounded-lg bg-muted/50 p-3"><ShoppingBag className="size-4 text-primary"/><p className="text-xs text-muted-foreground">{t("shopViews.sold")}</p><p className="text-xl font-semibold tabular-nums">{data.sold??"—"}</p></div><div className="rounded-lg bg-muted/50 p-3"><Settings className="size-4 text-primary"/><p className="text-xs text-muted-foreground">{t("shopViews.currency")}</p><p className="text-xl font-semibold">{data.currency??"—"}</p></div></div>}
    </ShopCard>)}</div>
    <div className="flex flex-wrap gap-2"><Button nativeButton={false} render={<Link href="/listings"/>}><Package/>{t("listings.title")}<ArrowUpRight/></Button><Button variant="outline" nativeButton={false} render={<Link href="/sales"/>}><ShoppingBag/>{t("nav.items.sales")}</Button></div>
  </Frame>;
}
