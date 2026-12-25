import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { AuthSession } from "@/lib/auth/store";
import { getLocale } from "@/lib/i18n/server";
import { sharedMetrics } from "@/lib/i18n/dictionaries/shared-metrics";
import { shopLibrary } from "@/lib/i18n/dictionaries/shop-library";
import type { Access } from "@/lib/team/access";
import { assignedReport, shopActivity, shopMetrics } from "@/lib/team/reports";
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
  const locale = await getLocale();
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
  const metrics = await shopMetrics(session, access, sales, query);
  if (!metrics) return invalid;
  if (sales && !metrics.access.keys.some(key => key.startsWith("sales."))) return denied;
  return <div className="min-w-0 space-y-6">
    <SharedDashboard data={metrics} locale={locale} sales={sales}/>
    {sales && <SharedSales session={session} data={metrics} locale={locale}/>}
  </div>;
}
