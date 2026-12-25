import { Suspense } from "react";
import { ArrowLeft, CircleHelp, LayoutGrid, Package, ShoppingBag, type LucideIcon } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import Link from "@/components/ui/navigation-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccountSession } from "@/lib/auth";
import { formatMinor, validRange } from "@/lib/etsy/dashboard-metrics";
import { INTL_TAGS } from "@/lib/i18n/config";
import { assignedReports } from "@/lib/i18n/dictionaries/assigned-reports";
import { managedOverviewLabels } from "@/lib/i18n/dictionaries/managed-overview";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { sharedSwitcher } from "@/lib/i18n/dictionaries/shared-switcher";
import { sharedWork } from "@/lib/i18n/dictionaries/shared-work";
import { getT } from "@/lib/i18n/server";
import { managedOverview, type ManagedOverview } from "@/lib/team/reports";
import { SelectShopButton } from "../(accounts)/shops/select-shop-button";

type Props={searchParams:Promise<Record<string,string|string[]|undefined>>};
type Points=ManagedOverview["charts"]["orders"];
const card="min-w-0 rounded-xl border bg-card p-4 shadow-xs";

function Stat({label,value,icon:Icon,scope}:{label:string;value:string;icon?:LucideIcon;scope?:string}){
  return <div className="min-w-0 space-y-1">
    <div className="flex items-center gap-2 text-sm text-muted-foreground">{Icon && <Icon className="size-4"/>}{label}</div>
    <p className="break-words text-xl font-semibold tracking-tight tabular-nums">{value}</p>
    {scope && <p className="text-xs text-muted-foreground">{scope}</p>}
  </div>;
}

function Ranking({title,points,format}:{title:string;points:Points;format:(value:number)=>string}){
  if(!points.length)return null;
  const max=points.reduce((n,item)=>Math.max(n,Math.abs(item.value)),1);
  return <section className={card}>
    <h3 className="mb-3 text-sm font-semibold">{title}</h3>
    <ol className="space-y-3">
      {points.map(item=><li key={item.id}>
        <div className="mb-1 flex justify-between gap-2 text-sm">
          <span className="truncate" title={item.name}>{item.name}</span>
          <span className="shrink-0 font-medium tabular-nums">{format(item.value)}</span>
        </div>
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className={item.value<0?"h-full rounded-full bg-destructive":"h-full rounded-full bg-primary/80"}
            style={{width:Math.abs(item.value)/max*100+"%"}}/>
        </div>
      </li>)}
    </ol>
  </section>;
}

async function Overview({searchParams}:Props){
  const [session,query,{locale,t}]=await Promise.all([requireAccountSession(),searchParams,getT()]);
  const d=managedOverviewLabels[locale],reports=assignedReports[locale],shops=sharedSwitcher[locale],nav=sharedWork[locale];
  const owner=query.owner;
  const invalidDates=(query.from!==undefined||query.to!==undefined)&&!validRange(query.from,query.to);
  const data=await managedOverview(session,owner,query);
  if(!data){
    const reset=invalidDates && typeof owner==="string" && /^[a-f0-9]{24}$/.test(owner);
    return <main className="mx-auto mt-20 max-w-md space-y-4 p-5">
      <p role="alert">{reset?d.dates:d.unavailable}</p>
      <Link className={buttonVariants({variant:"outline"})} href={reset?"/managed?owner="+owner:"/workspace"}>
        <ArrowLeft/>{reset?d.reset:ownerLabels[locale].workspace}
      </Link>
    </main>;
  }
  const {range,total,coverage,charts,rows,totals,page,pages}=data;
  const tag=INTL_TAGS[locale],numbers=new Intl.NumberFormat(tag);
  const amount=(value:number|null,currency:string)=>formatMinor(value,currency,tag);
  const base="/managed?owner="+data.owner.key;
  const dated=base+"&from="+range.from+"&to="+range.to;
  const presets=[["7",t("shopDash.last7")],["30",t("shopDash.last30")],["90",t("shopDash.last90")],
    ["month",t("shopDash.month")],["lastMonth",t("shopDash.lastMonth")]];
  const scope=(n:number)=>n<total?d.scope+" "+n+"/"+total:undefined;
  const limited=Object.values(coverage).some(n=>n<total);
  const moneyKeys=(["revenue","cost","profit"] as const).filter(key=>data.show[key]);
  const labels={revenue:t("shopDash.revenue"),cost:t("shopDash.expenses"),profit:t("shopDash.profit")};
  const compare=charts.orders.length || charts.listings.length || charts.money.some(c=>c.revenue.length || c.profit.length);
  return <DashboardShell overview={data.owner}>
    <div data-testid="managed-overview" className="mx-auto w-full min-w-0 max-w-7xl space-y-6">
      <header className="space-y-1">
        <Link className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" href="/workspace">
          <ArrowLeft className="size-4"/>{shops.shared}
        </Link>
        <h1 className="break-words font-heading text-2xl font-semibold tracking-tight sm:text-3xl">{data.owner.name} · {t("shops.all")}</h1>
        <p className="break-words text-sm text-muted-foreground">{data.workspace!==data.owner.name && data.workspace+" · "}{d.source}</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
        <nav className="flex flex-wrap gap-1" aria-label={t("shopDash.from")+" – "+t("shopDash.to")}>
          {presets.map(([p,label])=><Link key={p} href={base+"&p="+p} aria-current={range.preset===p?"page":undefined}
            className={buttonVariants({variant:range.preset===p?"default":"ghost",size:"sm"})}>{label}</Link>)}
        </nav>
        <form action="/managed" method="get" className="flex min-w-0 flex-wrap items-center gap-2">
          <input type="hidden" name="owner" value={data.owner.key}/>
          {(["from","to"] as const).map(field=><Input key={field+range[field]} type="date" name={field}
            aria-label={field==="from"?t("shopDash.from"):t("shopDash.to")} required defaultValue={range[field]}
            max={new Date().toISOString().slice(0,10)} className="w-36"/>)}
          <Button size="sm" variant="outline" type="submit">{t("shopDash.apply")}</Button>
        </form>
      </div>
      <div className="space-y-3">
        {(limited || data.missingCosts) && <div role="status" className="flex items-start gap-2 rounded-lg bg-muted/70 p-3 text-sm">
          <CircleHelp className="mt-0.5 size-4 shrink-0"/><div>{limited && <p>{d.limited}</p>}{data.missingCosts && <p>{d.missing}</p>}</div>
        </div>}
        <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
          <div className={card}><Stat label={d.shops} value={numbers.format(total)} icon={LayoutGrid}/></div>
          {totals.listings!==null && <div className={card}><Stat label={reports.listings}
            value={numbers.format(totals.listings)} icon={Package} scope={scope(coverage.listings)}/></div>}
          {totals.orders!==null && <div className={card}><Stat label={reports.orders}
            value={numbers.format(totals.orders)} icon={ShoppingBag} scope={scope(coverage.orders)}/></div>}
        </div>
        {totals.amounts.map(line=><section key={line.currency} className={card}>
          <h2 className="mb-3 text-sm font-semibold">{line.currency}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {moneyKeys.map(key=><Stat key={key} label={labels[key]} value={amount(line[key],line.currency)} scope={scope(coverage[key])}/>)}
          </div>
        </section>)}
        {!!moneyKeys.length && !totals.amounts.length && <p className="text-sm text-muted-foreground">{d.empty}</p>}
      </div>
      {!!compare && <section className="space-y-3">
        <h2 className="font-heading text-lg font-semibold">{t("shopDash.shopCompare")} · {d.rank}</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Ranking title={reports.orders} points={charts.orders} format={numbers.format}/>
          <Ranking title={reports.listings} points={charts.listings} format={numbers.format}/>
          {charts.money.flatMap(series=>(["revenue","profit"] as const).map(key=>
            <Ranking key={key+series.currency} title={labels[key]+" · "+series.currency}
              points={series[key]} format={v=>amount(v,series.currency)}/>))}
        </div>
      </section>}
      <section className="space-y-3">
        <h2 className="font-heading text-lg font-semibold">{d.summary}</h2>
        {!!moneyKeys.length && <p className="text-sm text-muted-foreground">{reports.costNote}</p>}
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {rows.map(row=><article key={row.id} className={card+" space-y-3"}>
            <header className="flex flex-wrap items-center justify-between gap-2">
              <SelectShopButton id={"shared:"+row.id} label={row.name} icon="open" destination={dated}/>
              <span className="max-w-full truncate rounded-md bg-muted px-2 py-1 text-xs font-medium">{row.role||shops.custom}</span>
            </header>
            {row.listings===null && row.orders===null && !row.amounts.length &&
              <p className="text-sm text-muted-foreground">{row.financial?d.empty:d.restricted}</p>}
            <dl className="space-y-1.5 text-sm">
              {row.listings!==null && <div className="flex justify-between gap-2"><dt>{reports.listings}</dt><dd>{numbers.format(row.listings)}</dd></div>}
              {row.orders!==null && <div className="flex justify-between gap-2"><dt>{reports.orders}</dt><dd>{numbers.format(row.orders)}</dd></div>}
              {row.amounts.map(line=><div key={line.currency} className="space-y-1 border-t pt-2">
                <dt className="text-xs font-semibold text-muted-foreground">{line.currency}</dt>
                <dd>{moneyKeys.map(key=>line[key]!==null && <div key={key} className="flex flex-wrap justify-between gap-2">
                  <span>{labels[key]}</span><span className="font-medium tabular-nums">{amount(line[key],line.currency)}</span>
                </div>)}</dd>
              </div>)}
            </dl>
          </article>)}
        </div>
        {pages>1 && <nav className="flex items-center justify-center gap-3 text-sm" aria-label={d.summary}>
          {page>1 && <Link href={dated+"&page="+(page-1)} className={buttonVariants({variant:"outline"})}>{nav.previous}</Link>}
          <span>{page} / {pages}</span>
          {page<pages && <Link href={dated+"&page="+(page+1)} className={buttonVariants({variant:"outline"})}>{nav.next}</Link>}
        </nav>}
      </section>
    </div>
  </DashboardShell>;
}

export default function Page(props:Props){
  return <Suspense fallback={<Skeleton className="m-6 h-80"/>}><Overview {...props}/></Suspense>;
}
