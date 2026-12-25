import { DashboardDrive } from "./settings/dashboard-drive";
import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { connection } from "next/server";
import Link from "@/components/ui/navigation-link";
import { ChevronRight } from "lucide-react";
import { Suspense } from "react";
import { InboxView, StatusPill } from "@/components/inbox/inbox-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession, requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { PerformanceDashboard } from "@/components/shops/performance-dashboard";
import { getT } from "@/lib/i18n/server";
import { buildInbox, inboxTaskTotal } from "@/lib/inbox/model";
import { loadInboxData } from "@/lib/inbox/repository";

async function InboxContent() {
  // Veritabani her istekte okunur.
  await connection();
  await requireSession();
  const [{ t }, data] = await Promise.all([getT(), loadInboxData()]);
  const categories = buildInbox(data);
  const total = inboxTaskTotal(categories);
  const c = data.connections;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">{t("inbox.title")}</h1>
            {total > 0 ? <span className="text-sm text-muted-foreground">{t("inbox.openTasks", { count: total })}</span> : null}
          </div>
          <p className="text-sm text-muted-foreground">{t("inbox.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill label={t("inbox.status.etsy")} ok={c.etsyConnected} okLabel={t("inbox.status.connected")} badLabel={t("inbox.status.disconnected")} href="/settings#connection" />
          <StatusPill label={t("inbox.status.drive")} ok={c.driveConnected} okLabel={t("inbox.status.connected")} badLabel={t("inbox.status.disconnected")} href="/?drive=1#drive" />
        </div>
      </div>
      <InboxView categories={categories} t={t} />
    </div>
  );
}

function InboxSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

async function DashboardContent({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
  await connection();
  const session=await requireAccountSession(),state=await currentShopState(session),{t}=await getT();
  const params = await searchParams;
  const selected = state.shops.some(shop => shop.id === state.view.selectedId && !shop.archivedAt);
  const expanded = params.operations === "1";
  const query = new URLSearchParams();
  for (const key of ["p", "from", "to"]) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  if (!expanded) query.set("operations", "1");
  const href = "/" + (query.size ? "?" + query : "") + "#operations";
  return (
    <>
      <PerformanceDashboard session={session} params={params}/>
      <Suspense fallback={<Skeleton className="h-14 w-full"/>}><DashboardDrive params={params}/></Suspense>
      {selected && (
        <section id="operations" className="scroll-mt-16 rounded-xl border bg-card p-4">
          <Link href={href} prefetch={false} replace aria-expanded={expanded} aria-controls="operations-content"
            className="flex items-center gap-2 text-sm font-medium">
            <ChevronRight aria-hidden className={expanded ? "size-4 rotate-90" : "size-4"}/>
            {t("shopDash.operations")}
          </Link>
          <div id="operations-content" hidden={!expanded}>
            {expanded && <div className="mt-4"><Suspense fallback={<InboxSkeleton/>}><InboxContent/></Suspense></div>}
          </div>
        </section>
      )}
    </>
  );
}
function HomePage({searchParams}:{searchParams:Promise<Record<string,unknown>>}) {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<InboxSkeleton />}>
        <DashboardContent searchParams={searchParams}/>
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/" {...props} owner={()=><HomePage {...props}/>}/>;
}
