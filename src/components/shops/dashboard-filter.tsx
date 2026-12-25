"use client";

import {useTransition} from "react";
import {useRouter} from "next/navigation";
import {ChevronDown, LoaderCircle, Store} from "lucide-react";
import {summaryLink, type dashboardFilter} from "@/lib/etsy/dashboard-filter";
import type {DashboardRange} from "@/lib/etsy/dashboard-metrics";

type Props = ReturnType<typeof dashboardFilter> & {
  range: DashboardRange;
  label: string;
  all: string;
};

export function DashboardFilter({shops, value, range, label, all}:Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <label className="flex w-full min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground sm:w-64">
    {label}
    <span className="relative flex items-center">
      <Store aria-hidden className="pointer-events-none absolute left-3 size-4"/>
      <select data-testid="dashboard-filter" className="h-10 w-full min-w-0 appearance-none truncate rounded-lg border bg-card px-9 text-sm font-medium text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        value={value} disabled={pending} onChange={event=>{
          const url = summaryLink(event.currentTarget.value,range);
          start(()=>router.replace(url,{scroll:false}));
        }}>
        <option value="all">{all}</option>
        {shops.map(shop=><option key={shop.id} value={shop.id}>{shop.name}</option>)}
      </select>
      {pending ? <LoaderCircle aria-hidden className="pointer-events-none absolute right-3 size-4 animate-spin"/>
        : <ChevronDown aria-hidden className="pointer-events-none absolute right-3 size-4"/>}
    </span>
  </label>;
}
