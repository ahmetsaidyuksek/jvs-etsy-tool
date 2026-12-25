import { Suspense } from "react";
import {assignedShops} from "@/lib/team/access";
import {sharedSwitcher} from "@/lib/i18n/dictionaries/shared-switcher";
import {sharedWork} from "@/lib/i18n/dictionaries/shared-work";
import { WorkspaceLinks } from "@/components/workspace-links";
import { getT } from "@/lib/i18n/server";
import { SelectShopButton } from "../shops/select-shop-button";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { Skeleton } from "@/components/ui/skeleton";
async function Workspace() {
  const session=await requireAccountSession();
  const [state,shared,{t,locale}]=await Promise.all([currentShopState(session),assignedShops(session),getT()]);
  const d=sharedSwitcher[locale];
  return <section className="mx-auto max-w-4xl space-y-5">
    <h1 className="text-2xl font-semibold">{session.workspaceName}</h1>
    <WorkspaceLinks/>
    {shared.length>0&&<>
      <h2 className="text-lg font-semibold">{d.shared}</h2>
      <div className="grid gap-3 sm:grid-cols-2">{shared.slice(0,12).map(s=>
        <article key={s.shopRecordId} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4">
          <div className="min-w-0"><h3 className="truncate font-semibold">{s.name}</h3>
          <p className="truncate text-sm text-muted-foreground">{s.workspace} · {s.roleName??d.custom}</p></div>
          <SelectShopButton id={"shared:"+s.shopRecordId} label={sharedWork[locale].open} icon="open"/>
        </article>)}</div>
      {shared.length>12&&<p className="text-sm text-muted-foreground">{sharedWork[locale].more}</p>}
    </>}
    <h2 className="text-lg font-semibold">{d.mine}</h2>
    <SelectShopButton id="all" label={t("shops.all")} icon="all"/>
    <div className="grid gap-3 sm:grid-cols-2">
      {state.shops.filter(shop => !shop.archivedAt).map(shop =>
        <SelectShopButton key={shop.id} id={shop.id} label={shop.name ?? shop.etsyShopId} icon="open"/>)}
    </div>
  </section>;
}
export default function WorkspacePage() { return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Workspace/></Suspense>; }
