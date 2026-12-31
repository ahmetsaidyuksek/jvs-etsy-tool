import { MockupLabLink } from "@/components/mockup-lab-link";
import "server-only";
import {currentShopState} from "@/lib/etsy/shop-view";
import {dashboardFilter} from "@/lib/etsy/dashboard-filter";
import {DashboardFilter} from "./dashboard-filter";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { loadDashboardMetrics } from "@/lib/etsy/dashboard-cache";
import Link from "@/components/ui/navigation-link";
import { CircleAlert, CircleDollarSign, LayoutGrid, Package, ShoppingBag, Store, ChartNoAxesCombined } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getT } from "@/lib/i18n/server";
import { INTL_TAGS } from "@/lib/i18n/config";
import type { AuthSession } from "@/lib/auth/store";
import { ownerDashboardShops, type ShopRecord } from "@/lib/etsy/scoped-shop";
import { aggregateFinance, currencyScale, dashboardRange, expenseTotal, financialRows, formatMinor, type DashboardMetrics, type FinanceRow, type DashboardRange } from "@/lib/etsy/dashboard-metrics";
import { readShopExpenses } from "@/lib/etsy/shop-expenses";
import { ExpenseEditor } from "./expense-editor";
const palette=["#397d71","#b5814f","#6879b1","#ad6271","#8b9951","#6a8ea7","#a17ab0","#c5a056"];
const number=(n:number|null,locale:string)=>n===null?"—":new Intl.NumberFormat(locale).format(n);
type Part={name:string;value:number};
function Donut({parts,title,empty,locale}:{parts:Part[];title:string;empty:string;locale:string}){
  const sum=parts.reduce((n,p)=>n+p.value,0),circ=2*Math.PI*42;
  const segments=parts.map((p,i)=>({ ...p,len:sum?circ*p.value/sum:0,start:sum?circ*parts.slice(0,i).reduce((n,v)=>n+v.value,0)/sum:0,color:palette[i%palette.length] }));
  return <Card className="min-w-0"><CardHeader><CardTitle className="text-sm">{title}</CardTitle></CardHeader><CardContent>
    {sum===0?<p className="grid h-40 place-items-center text-sm text-muted-foreground">{empty}</p>:<div className="flex flex-wrap items-center justify-center gap-5">
      <svg viewBox="0 0 112 112" className="size-36 shrink-0" role="img" aria-label={title}><circle cx="56" cy="56" r="42" fill="none" className="stroke-muted" strokeWidth="17"/>{segments.map(({name,value,len,start,color},i)=>value>0&&<circle key={i} cx="56" cy="56" r="42" fill="none" stroke={color} strokeWidth="17" strokeDasharray={len+" "+Math.max(0,circ-len)} strokeDashoffset={-start} transform="rotate(-90 56 56)"><title>{name}: {number(value,locale)}</title></circle>)}<text x="56" y="59" textAnchor="middle" className="fill-foreground text-[15px] font-semibold">{number(sum,locale)}</text></svg>
      <ul className="min-w-32 flex-1 space-y-2 text-sm">{segments.map(({name,value,color},i)=><li key={i} className="flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{backgroundColor:color}}/><span className="min-w-0 flex-1 truncate" title={name}>{name}</span><span className="text-right tabular-nums">{number(value,locale)}</span><span className="w-10 text-right text-xs text-muted-foreground">{sum?Math.round(value/sum*100):0}%</span></li>)}</ul>
    </div>}
  </CardContent></Card>;
}
function Trend({days,range,currency,locale,title,empty}:{days:Record<string,{revenue:number;orders:number}>;range:DashboardRange;currency:string;locale:string;title:string;empty:string}){
  const start=Date.parse(range.from+"T00:00:00Z"),end=Date.parse(range.to+"T00:00:00Z");
  const points=Array.from({length:Math.round((end-start)/86400000)+1},(_,i)=>{const day=new Date(start+i*86400000).toISOString().slice(0,10);return {day,value:days[day]?.revenue??0};});
  const min=Math.min(0,...points.map(p=>p.value)),max=Math.max(0,...points.map(p=>p.value)),span=Math.max(1,max-min),width=600,height=156,base=15+(max/span)*125,y=(v:number)=>15+(max-v)/span*125,bw=(width-24)/points.length;
  return <Card><CardHeader><CardTitle className="text-sm">{title} · {currency}</CardTitle><CardDescription>{range.from} — {range.to}</CardDescription></CardHeader><CardContent>
    {max===0&&min===0?<p className="grid h-40 place-items-center text-sm text-muted-foreground">{empty}</p>:<svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full" role="img" aria-label={title+" "+currency}>
      {[0,0.5,1].map(f=><line key={f} x1="12" x2={width-12} y1={15+f*125} y2={15+f*125} strokeDasharray="4 5" className="stroke-border"/>)}
      <line x1="12" x2={width-12} y1={base} y2={base} className="stroke-muted-foreground" strokeWidth="0.8"/>
      {points.map((p,i)=><rect key={p.day} x={12+i*bw+bw*.15} width={Math.max(1,bw*.7)} y={Math.min(y(p.value),base)} height={Math.abs(y(p.value)-base)} rx={Math.min(3,bw*.15)} className={p.value>=0?"fill-primary/75":"fill-destructive/70"}><title>{p.day}: {formatMinor(p.value,currency,locale)}</title></rect>)}
    </svg>}
    <div className="flex justify-between text-xs text-muted-foreground"><span>{range.from}</span><span>{range.to}</span></div>
  </CardContent></Card>;
}
function ProfitCompare({rows,currency,locale,title,notReady}:{rows:FinanceRow[];currency:string;locale:string;title:string;notReady:string}){
  const max=Math.max(1,...rows.map(r=>Math.abs(r.profit??0)));
  return <Card><CardHeader><CardTitle className="text-sm">{title} · {currency}</CardTitle></CardHeader><CardContent className="space-y-3">
    {rows.map(r=><div key={r.shopId} className="space-y-1"><div className="flex justify-between gap-2 text-sm"><span className="truncate">{r.name}</span><span className="shrink-0 tabular-nums">{r.profit===null?notReady:formatMinor(r.profit,currency,locale)}</span></div><div className="relative h-2.5 rounded-full bg-muted"><div className="absolute left-1/2 top-0 h-full w-px bg-muted-foreground/40"/>{r.profit!==null&&<div className={"absolute h-full rounded-full "+(r.profit<0?"bg-destructive/75":"bg-emerald-600/75")} style={{left:r.profit<0?(50-Math.abs(r.profit)/max*50)+"%":"50%",width:Math.abs(r.profit)/max*50+"%"}}/>}</div></div>)}
    </CardContent></Card>;
}
function Metric({label,value,icon:Icon,sub}:{label:string;value:string;icon:typeof Store;sub?:string}){return <Card className="min-w-0"><CardContent className="flex items-start justify-between gap-2 pt-5"><div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 break-words text-2xl font-semibold tracking-tight tabular-nums">{value}</p>{sub&&<p className="mt-1 text-xs text-muted-foreground">{sub}</p>}</div><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5"/></span></CardContent></Card>;}
export async function PerformanceDashboard({session,params}:{session:AuthSession;params:Record<string,unknown>}){
  const [{t,locale},shops,{view}]=await Promise.all([getT(),ownerDashboardShops(session),currentShopState(session)]);
  const filter=dashboardFilter(shops.map(s=>({id:s.id,name:s.name||"#"+s.etsyShopId})),view.selectedId,params.summary);
  const active=filter.value==="all"?shops:shops.filter(shop=>shop.id===filter.value);
  const loc=INTL_TAGS[locale],range=dashboardRange(params);
  if(!active.length)return <Card><CardContent className="py-10 text-center space-y-3"><Store className="mx-auto size-8 text-muted-foreground"/><h2 className="font-semibold">{t("shops.firstShop")}</h2><p className="text-sm text-muted-foreground">{t("shops.firstDescription")}</p><div className="flex flex-wrap justify-center gap-2"><Button nativeButton={false} render={<Link href="/shops?view=manage"/>}>{t("shops.manage")}</Button><MockupLabLink/></div></CardContent></Card>;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">{t("nav.items.home")}</h1>
      <div className="flex w-full min-w-0 flex-wrap items-end gap-3 sm:w-auto">
        <MockupLabLink/>
        <DashboardFilter {...filter} range={range} label={t("shopDash.filter")} all={t("shops.all")}/>
        <Button nativeButton={false} variant="outline" render={<Link href="/shops?view=manage"/>}><LayoutGrid/>{t("shops.manage")}</Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3"><div className="flex flex-wrap gap-1">{[["7",t("shopDash.last7")],["30",t("shopDash.last30")],["90",t("shopDash.last90")],["month",t("shopDash.month")],["lastMonth",t("shopDash.lastMonth")]].map(([p,label])=><Link key={p} href={"/?"+new URLSearchParams({p,summary:filter.value})} prefetch={false} className={buttonVariants({variant:range.preset===p?"default":"ghost",size:"sm"})}>{label}</Link>)}</div>
      <form method="get" action="/" key={range.from+range.to} className="flex min-w-0 flex-wrap items-center gap-2"><input type="hidden" name="summary" value={filter.value}/><Input aria-label={t("shopDash.from")} type="date" name="from" defaultValue={range.from} required className="w-36"/><Input aria-label={t("shopDash.to")} type="date" name="to" defaultValue={range.to} required className="w-36"/><Button type="submit" size="sm" variant="outline">{t("shopDash.apply")}</Button></form>
    </div>
    <Suspense key={JSON.stringify([active.map(shop=>shop.id), range.from, range.to])} fallback={
      <div aria-busy="true" className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label={t("shopDash.stores")} value={number(active.length,loc)} icon={Store}/>
          {[1,2,3].map(i => <Skeleton key={i} className="h-28 rounded-xl"/>)}
        </div>
        <Skeleton className="h-72 rounded-xl"/>
      </div>
    }>
      <DashboardReport session={session} active={active} range={range}/>
    </Suspense>
  </div>;
}

async function DashboardReport({session, active, range}: {
  session: AuthSession;
  active: ShopRecord[];
  range: DashboardRange;
}) {
  const { t, locale } = await getT();
  const loc = INTL_TAGS[locale];
  const [items,expenseResult]=await Promise.all([
    loadDashboardMetrics(session, active, range).catch(() => active.map(shop => ({ shop, data: null }))),
    readShopExpenses(session,active.map(s=>s.id),range).then(map=>({map,available:true})).catch(()=>({map:new Map(),available:false}))
  ]);
  const count=(pick:(m:DashboardMetrics)=>number|null)=>items.every(r=>r.data&&pick(r.data)!==null)?items.reduce((n,r)=>n+pick(r.data!)!,0):null;
  const totalListings=count(m=>m.totalListings),activeListings=count(m=>m.listingCounts.active),orders=count(m=>m.receipts?.complete?m.receipts.orders:null);
  const allCovered=items.every(r=>r.data?.receipts?.complete&&r.data.receipts.moneyComplete);
  const rows=financialRows(items,expenseResult.map),totals=aggregateFinance(rows,allCovered);
  const hasPartial=items.some(r=>!r.data||r.data.totalListings===null||!r.data.receipts?.complete||!r.data.receipts.moneyComplete);
  const countNames={active:t("shopViews.active"),draft:t("shopViews.draft"),inactive:t("shopViews.inactive"),expired:t("shopViews.expired"),sold_out:t("shopViews.soldOut")};
  return <div className="space-y-6">
    {hasPartial&&<div role="status" className="flex gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-sm"><CircleAlert className="size-5 shrink-0 text-amber-600"/>{t("shopDash.partial")}</div>}
    {!expenseResult.available&&<div role="alert" className="rounded-xl border border-destructive/25 p-3 text-sm text-destructive">{t("shopDash.expenseUnavailable")}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label={t("shopDash.stores")} value={number(active.length,loc)} icon={Store}/><Metric label={t("shopDash.totalListings")} value={number(totalListings,loc)} icon={Package} sub={t("shopDash.liveCount")}/><Metric label={t("shopDash.activeListings")} value={number(activeListings,loc)} icon={Package}/><Metric label={t("shopDash.paidOrders")} value={number(orders,loc)} icon={ShoppingBag} sub={range.from+" — "+range.to}/></div>
    {totals.map(v=><div key={v.currency} className="space-y-2"><div className="flex items-center gap-2"><Badge variant="outline">{v.currency}</Badge><p className="text-xs text-muted-foreground">{t("shopDash.currencyNote")}</p></div><div className="grid gap-3 sm:grid-cols-3"><Metric label={t("shopDash.revenue")} value={formatMinor(v.revenue,v.currency,loc)} icon={CircleDollarSign}/><Metric label={t("shopDash.expenses")} value={formatMinor(v.expenses,v.currency,loc)} icon={CircleDollarSign}/><Metric label={t("shopDash.profit")} value={formatMinor(v.profit,v.currency,loc)} icon={ChartNoAxesCombined} sub={v.profit===null?t("shopDash.costMissing"):undefined}/></div></div>)}
    {active.length>1 && <div className="grid gap-4 lg:grid-cols-2">
      <Donut title={t("shopDash.listingShare")} parts={totalListings===null?[]:items.map(r=>({name:r.shop.name??"#"+r.shop.etsyShopId,value:r.data!.totalListings!}))} empty={t("shopDash.noChart")} locale={loc}/>
      <Donut title={t("shopDash.orderShare")} parts={orders===null?[]:items.map(r=>({name:r.shop.name??"#"+r.shop.etsyShopId,value:r.data!.receipts!.orders}))} empty={t("shopDash.noChart")} locale={loc}/>
    </div>}
    {totals.map(v=><div key={v.currency} className={active.length>1?"grid gap-4 xl:grid-cols-2":"grid gap-4"}>{v.complete?<Trend range={range} currency={v.currency} locale={loc} title={t("shopDash.trend")} empty={t("shopDash.noChart")} days={v.days}/>:<Card><CardContent className="grid min-h-40 place-items-center text-sm text-muted-foreground">{t("shopDash.partial")}</CardContent></Card>}{active.length>1 && <ProfitCompare rows={v.members} currency={v.currency} locale={loc} title={t("shopDash.profitCompare")} notReady={t("shopDash.costMissing")} />}</div>)}
    <Card><CardHeader><CardTitle>{active.length>1?t("shopDash.shopCompare"):t("shopDash.details")}</CardTitle><CardDescription>{t("shopDash.profitBasis")}</CardDescription></CardHeader><CardContent className="overflow-x-auto">
      <table className="w-full min-w-[780px] text-sm"><thead className="border-b text-left text-xs text-muted-foreground"><tr><th className="py-3">{t("shops.workspaceShops")}</th><th>{t("shopDash.totalListings")}</th><th>{t("shopDash.paidOrders")}</th><th>{t("shopDash.revenue")}</th><th>{t("shopDash.expenses")}</th><th>{t("shopDash.profit")}</th><th>{t("shopDash.expenses")}</th></tr></thead><tbody>
      {items.flatMap(({shop,data})=>{
        const finances=rows.filter(r=>r.shopId===shop.id);
        if(!finances.length)return [<tr key={shop.id} className="border-b"><td className="py-3 font-medium">{shop.name??"#"+shop.etsyShopId}</td><td>{number(data?.totalListings??null,loc)}</td><td>{number(data?.receipts?.complete?data.receipts.orders:null,loc)}</td><td colSpan={4} className="text-muted-foreground">{t("shopDash.noFinancial")}</td></tr>];
        return finances.map((v,i)=><tr key={shop.id+"|"+v.currency} className="border-b last:border-0"><td className="py-3 pr-3"><span className="font-medium">{v.name}</span><p className="text-xs text-muted-foreground">{v.currency} {i===0&&data&&Object.entries(data.listingCounts).map(([k,n])=>n!==null?countNames[k as keyof typeof countNames]+": "+n:"").filter(Boolean).join(" · ")}</p></td><td className="tabular-nums">{i===0?number(data?.totalListings??null,loc):"—"}</td><td className="tabular-nums">{v.complete?number(v.sales.orders,loc):"—"}</td><td className="whitespace-nowrap tabular-nums">{formatMinor(v.complete?v.sales.revenue:null,v.currency,loc)}</td><td className="whitespace-nowrap tabular-nums">{formatMinor(v.expenses?expenseTotal(v.expenses):null,v.currency,loc)}</td><td className={"whitespace-nowrap font-medium tabular-nums "+(v.profit!==null?v.profit>=0?"text-emerald-600 dark:text-emerald-400":"text-destructive":"text-muted-foreground")}>{formatMinor(v.profit,v.currency,loc)}</td><td className="py-2">{expenseResult.available&&<ExpenseEditor shopId={v.shopId} name={v.name} from={range.from} to={range.to} currency={v.currency} scale={currencyScale(v.currency)!} expenses={v.expenses}/>}</td></tr>);
      })}
      </tbody></table>
    </CardContent></Card>
  </div>;
}
