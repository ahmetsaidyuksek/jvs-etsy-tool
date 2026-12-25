import { ManagedReport } from "./managed-report";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import Link from "@/components/ui/navigation-link";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccountSession } from "@/lib/auth";
import { validRange } from "@/lib/etsy/dashboard-metrics";
import { managedOverviewLabels } from "@/lib/i18n/dictionaries/managed-overview";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { getT } from "@/lib/i18n/server";
import { managedOverview } from "@/lib/team/reports";

type Props={searchParams:Promise<Record<string,string|string[]|undefined>>};
async function Overview({searchParams}:Props){
  const [session,query,{locale}]=await Promise.all([requireAccountSession(),searchParams,getT()]);
  const d=managedOverviewLabels[locale];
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
  return <DashboardShell overview={data.owner}><ManagedReport data={data}/></DashboardShell>;
}

export default function Page(props:Props){
  return <Suspense fallback={<Skeleton className="m-6 h-80"/>}><Overview {...props}/></Suspense>;
}
