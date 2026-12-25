import {ManagedReport} from "@/app/managed/managed-report";
import {DashboardFilter} from "@/components/shops/dashboard-filter";
import {dashboardFilter} from "@/lib/etsy/dashboard-filter";
import {dashboardRange} from "@/lib/etsy/dashboard-metrics";
import {ownerKey} from "@/lib/owner-recent";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { AuthSession } from "@/lib/auth/store";
import { getT } from "@/lib/i18n/server";
import { sharedMetrics } from "@/lib/i18n/dictionaries/shared-metrics";
import { shopLibrary } from "@/lib/i18n/dictionaries/shop-library";
import { assignedShops, type Access } from "@/lib/team/access";
import { managedOverview, assignedReport, shopActivity, shopMetrics } from "@/lib/team/reports";
import { SharedActivity } from "./shared-activity";
import { SharedDashboard } from "./shared-dashboard";
import { SharedSales } from "./shared-sales";
import { Reports } from "./reports";

type Props = {
  session: AuthSession;
  access: Access;
  path: string;
  query: Record<string, string | string[] | undefined>;
};

export async function MetricsPage({ session, access, path, query }: Props) {
  const {locale,t} = await getT();
  const denied = <p role="alert" className="rounded-xl border p-5 text-sm">{shopLibrary[locale].denied}</p>;
  const d = sharedMetrics[locale];
  const invalid = <p role="alert" className="rounded-xl border p-5 text-sm">
    {d.dates} <Link href={path} prefetch={false} className="underline underline-offset-4">{d.back}</Link>
  </p>;
  if (path === "/activity") {
    const page = await shopActivity(session, access, query);
    return <SharedActivity page={page} locale={locale} query={query}/>;
  }
  if (path !== "/" && path !== "/sales") return denied;
  if (path === "/" && (query.report !== undefined || query.group !== undefined)) {
    const { report, group, from, to } = query;
    if (report !== access.workspaceId || Array.isArray(group) || Array.isArray(from) || Array.isArray(to)) return denied;
    const data = await assignedReport(session, { report, group, from, to }, access);
    return <div className="min-w-0 space-y-4">
      <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium hover:underline"><ArrowLeft className="size-4"/>{d.back}</Link>
      <Reports data={data} locale={locale} requested={Number(query.page)}/>
    </div>;
  }
  const sales = path === "/sales";
  if (!sales) {
    const allowed = (await assignedShops(session)).filter(shop=>shop.workspaceId===access.workspaceId);
    if (!allowed.some(shop=>shop.shopRecordId===access.shopRecordId)) return denied;
    const filter = dashboardFilter(allowed.map(shop=>({id:shop.shopRecordId,name:shop.name})),access.shopRecordId,query.summary);
    const picker = <DashboardFilter {...filter} range={dashboardRange(query)} label={t("shopDash.filter")} all={t("shops.all")}/>;
    if (filter.value==="all") {
      const data = await managedOverview(session,ownerKey(session.accountId,access.workspaceId),query);
      return <div className="min-w-0 space-y-5">{picker}{data?<ManagedReport data={data} inline/>:invalid}</div>;
    }
    const selected = allowed.find(shop=>shop.shopRecordId===filter.value);
    if (!selected) return denied;
    const metrics = await shopMetrics(session,selected,false,query);
    return <div className="min-w-0 space-y-5">
      {picker}
      {metrics?<SharedDashboard data={metrics} locale={locale} sales={false} previewOnly={filter.value!==access.shopRecordId}/>:invalid}
    </div>;
  }
  const metrics = await shopMetrics(session, access, sales, query);
  if (!metrics) return invalid;
  if (!metrics.access.keys.some(key => key.startsWith("sales."))) return denied;
  return <div className="min-w-0 space-y-6">
    <SharedDashboard data={metrics} locale={locale} sales={sales}/>
    <SharedSales session={session} data={metrics} locale={locale}/>
  </div>;
}
