import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { connection } from "next/server";
import { Suspense } from "react";
import { SalesDashboard } from "@/components/sales/sales-dashboard";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession, requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { ScopedSales } from "@/components/shops/scoped-views";
import { getSalesPage } from "@/lib/sales/service";

// Ilk esitleme (365 gun) sayfadaki dugmeyle yapilir; uzun surebilir.
export const maxDuration = 300;

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Donem: ?p=7|30|month|lastMonth|90|year ya da ?from=YYYY-MM-DD&to=YYYY-MM-DD (UTC gun). Varsayilan son 30 gun. */
function rangeOf(sp: SearchParams): { from: Date; to: Date; preset: string | null } {
  const today = new Date(`${iso(new Date())}T00:00:00.000Z`);
  const from = one(sp.from);
  const to = one(sp.to);
  if (from && to && DATE_RE.test(from) && DATE_RE.test(to) && from <= to) return { from: new Date(`${from}T00:00:00.000Z`), to: new Date(`${to}T00:00:00.000Z`), preset: null };
  const p = one(sp.p) ?? "30";
  const d = (n: number) => new Date(today.getTime() - (n - 1) * 86_400_000);
  if (p === "7") return { from: d(7), to: today, preset: p };
  if (p === "90") return { from: d(90), to: today, preset: p };
  if (p === "month") return { from: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), to: today, preset: p };
  if (p === "lastMonth") return { from: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)), to: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)), preset: p };
  if (p === "year") return { from: new Date(Date.UTC(today.getUTCFullYear(), 0, 1)), to: today, preset: p };
  return { from: d(30), to: today, preset: "30" };
}

async function Content({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  const session=await requireAccountSession(),state=await currentShopState(session);
  if(!state.shops.some(shop => shop.id === state.view.selectedId && !shop.archivedAt))return <ScopedSales groupName={state.view.groupName} session={session} shops={state.shops} selectedId={state.view.selectedId} params={await searchParams}/>;
  await requireSession();
  const params = await searchParams;
  const r = rangeOf(params);
  const data = await getSalesPage(r.from, r.to, one(params.currency));
  const selected = state.shops.find(shop => shop.id === state.view.selectedId);
  return <>
    {selected && <a className="text-sm font-medium underline" href="/shops">{selected.name || selected.etsyShopId} · Etsy #{selected.etsyShopId}</a>}
    <SalesDashboard key={data.currency} data={data} range={{ from: iso(r.from), to: iso(r.to) }} preset={r.preset} /></>;
}

function SalesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/sales" {...props} owner={()=><SalesPage {...props}/>}/>;
}
