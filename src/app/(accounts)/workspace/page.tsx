import { Suspense } from "react";
import { WorkspaceLinks } from "@/components/workspace-links";
import { getT } from "@/lib/i18n/server";
import { SelectShopButton } from "../shops/select-shop-button";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { Skeleton } from "@/components/ui/skeleton";
async function Workspace() {
  const session=await requireAccountSession();
  const state=await currentShopState(session);
  const { t } = await getT();
  return <section className="mx-auto max-w-4xl space-y-5">
    <h1 className="text-2xl font-semibold">{session.workspaceName}</h1>
    <WorkspaceLinks/>
    <SelectShopButton id="all" label={t("shops.all")} icon="all"/>
    <div className="grid gap-3 sm:grid-cols-2">
      {state.shops.filter(shop => !shop.archivedAt).map(shop =>
        <SelectShopButton key={shop.id} id={shop.id} label={shop.name ?? shop.etsyShopId} icon="open"/>)}
    </div>
  </section>;
}
export default function WorkspacePage() { return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Workspace/></Suspense>; }
