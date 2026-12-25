import { DashboardDrive } from "./settings/dashboard-drive";
import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { connection } from "next/server";
import { Suspense } from "react";
import { InboxView } from "@/components/inbox/inbox-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { PerformanceDashboard } from "@/components/shops/performance-dashboard";
import { getT } from "@/lib/i18n/server";
import { dashboardTasks } from "@/lib/inbox/dashboard";
import {getConnectionInfo} from "@/lib/drive/connection";
import { loadInboxData } from "@/lib/inbox/repository";

async function InboxContent(){
  const session=await requireAccountSession();
  const [{t},{shops,view}]=await Promise.all([getT(),currentShopState(session)]);
  const selected=shops.find(s=>s.id===view.selectedId&&!s.archivedAt);
  const data=selected?await loadInboxData():null;
  const drive=data?null:await getConnectionInfo();
  const tasks=dashboardTasks(data,{
    legacy:view.legacyBusiness,hasShops:shops.some(s=>!s.archivedAt),
    driveConnected:!!drive,root:!!drive?.rootFolderId,
  });
  return <InboxView t={t} tasks={tasks} shop={selected?.name??undefined}/>;
}

async function DashboardContent({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
  await connection();
  const session=await requireAccountSession();
  const params=await searchParams;
  return <>
    <Suspense fallback={null}><InboxContent/></Suspense>
    <PerformanceDashboard session={session} params={params}/>
    <Suspense fallback={<Skeleton className="h-14 w-full"/>}><DashboardDrive params={params}/></Suspense>
  </>;
}
function HomePage({searchParams}:{searchParams:Promise<Record<string,unknown>>}) {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<Skeleton className="h-40 w-full"/>}>
        <DashboardContent searchParams={searchParams}/>
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/" {...props} owner={()=><HomePage {...props}/>}/>;
}
