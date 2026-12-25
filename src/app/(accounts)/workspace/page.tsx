import { listShopGroups } from "@/lib/shop-groups";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { WorkspaceLinks } from "@/components/workspace-links";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { Skeleton } from "@/components/ui/skeleton";
import { ownerKey, recentShops, RECENT_SHOPS } from "@/lib/owner-recent";
import { ownerDirectory } from "@/lib/owner-directory";
import { WorkspaceDirectory } from "./workspace-directory";

async function Workspace() {
  const session=await requireAccountSession();
  const [state,shared,store,tags]=await Promise.all([
    currentShopState(session),ownerDirectory(session,{term:"",owner:null,desc:false,page:0}),cookies(),listShopGroups(session.workspaceId),
  ]);
  const shops=state.view.groupId?await listWorkspaceShops(session):state.shops;
  const recent=recentShops(store.get(RECENT_SHOPS)?.value);
  const key=ownerKey(session.accountId,session.workspaceId);
  const mine=shops.filter(s=>!s.archivedAt && (s.source==="managed" || (session.legacyAccess && s.source==="legacy")))
    .map(shop=>({id:shop.id,tags:tags.filter(t=>t.shopIds.includes(shop.id)).map(t=>t.name),name:shop.name||"#"+shop.etsyShopId,recent:recent.matches(key,shop.id)}))
    .sort((a,b)=>Number(b.recent)-Number(a.recent)||a.name.localeCompare(b.name));
  return <section className="mx-auto max-w-4xl space-y-5">
    <h1 className="break-words text-2xl font-semibold">{session.workspaceName}</h1>
    <WorkspaceLinks/>
    <WorkspaceDirectory key={key} mine={mine} shared={shared} active={state.view.groupId ? null : state.view.selectedId}
      sharedId={state.view.shared?.shopRecordId}
      activeOwner={state.view.shared && ownerKey(session.accountId,state.view.shared.workspaceId)}/>
  </section>;
}
export default function WorkspacePage() { return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Workspace/></Suspense>; }
