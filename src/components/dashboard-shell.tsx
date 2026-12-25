import { HeaderAccount } from "@/components/account-menu";
import { CloudOff } from "lucide-react";
import Link from "next/link";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { getLocale } from "@/lib/i18n/server";
import {sharedRoutes} from "@/lib/team/navigation";
import {platformPrisma as db} from "@/lib/db";
import {Presence} from "@/components/presence";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileSidebar } from "@/components/mobile-sidebar";
import { CommandPalette } from "@/components/command-palette";
import { HeaderPanels } from "@/components/header-panels";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppTitle } from "@/components/app-title";
import { TooltipProvider } from "@/components/ui/tooltip";
import { requireAccountSession } from "@/lib/auth";
import { ScopeGuard } from "@/components/scope-guard";
import { AccountSync } from "@/components/browser-accounts";
import { browserAccounts } from "@/lib/auth/browser-accounts";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { menuSeed } from "@/lib/shop-directory";
import { ownerKey } from "@/lib/owner-recent";
import { listShopGroups } from "@/lib/shop-groups";
import { currentShopState, mutationScope } from "@/lib/etsy/shop-view";
import { Skeleton } from "@/components/ui/skeleton";

async function DriveNotice({workspaceId}:{workspaceId:string}){
  const [drive,locale]=await Promise.all([db.googleConnection.findFirst({where:{workspaceId},select:{id:true}}),getLocale()]);
  if(drive)return null;
  const d=ownerLabels[locale];
  return <Link href="/account?drive=1#drive" prefetch={false} title={d.driveHint} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-amber-800 hover:bg-amber-500/10 dark:text-amber-300">
    <CloudOff className="size-4"/><span className="sr-only lg:not-sr-only">{d.drive}</span>
  </Link>;
}

type Overview={key:string;name:string};
async function Shell({children,ownerOnly,overview}:{children:ReactNode;ownerOnly:boolean;overview?:Overview}){
  const session=await requireAccountSession();
  if(ownerOnly&&!session.legacyAccess)redirect("/workspace");
  const [state,available,groups,accounts,assigned] = await Promise.all([
    currentShopState(session), listWorkspaceShops(session), listShopGroups(session.workspaceId), browserAccounts(session),
    !overview && session.mfaVerifiedAt && session.emailVerified ? db.teamAssignment.findFirst({
      where:{accountId:session.accountId,membership:{role:"member",suspendedAt:null},OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},
      select:{shopRecordId:true},
    }):null,
  ]);
  const {shops,...seed}=menuSeed(available,groups,session.legacyAccess,state.view.selectedId,state.view.groupId);
  // The read-only overview has its own navigation. Leave the signed selection
  // intact for other tabs and the scope guard on the next shop switch.
  const access=overview?undefined:state.view.shared;
  const shared=access?{id:access.shopRecordId,name:access.name,workspace:access.workspace,role:access.roleName,
    ownerKey:ownerKey(session.accountId,access.workspaceId)}:null;
  const allowed=overview?[]:access?sharedRoutes(access.keys,access.isAdmin):state.view.lostShared?[]:undefined;
  const switcher = { ...seed, shared,overview,allowed,hasShared:!!assigned || !!access || !!overview, groupId: overview?undefined:state.view.groupId, preferenceKey: "shop-favorites:" + session.workspaceId + ":" + session.accountId };
  if(ownerOnly&&!state.view.legacyBusiness)redirect("/shops?unavailable=1");
  const profile={firstName:session.firstName,lastName:session.lastName,displayName:session.displayName,email:session.email,accounts};
  const legacyBusiness=!overview&&state.view.legacyBusiness;
  const isolated=!overview&&!legacyBusiness&&state.view.selectedId===null;
  const selectedShop=!overview&&state.shops.find(s=>s.id===state.view.selectedId&&!s.archivedAt);
  const selectedId=overview?null:state.view.selectedId;
  const scope=mutationScope(session,state.view);
  return <TooltipProvider><div key={scope} className="min-h-screen" data-workspace={overview?.key??access?.workspaceId??session.workspaceId} data-shop={selectedId??""}>
    <AccountSync marker={accounts.marker}/><ScopeGuard scope={scope}/><Suspense><Presence shop={shared?.id}/></Suspense>
    <div className="print:hidden"><AppSidebar switcher={switcher} shops={shops} selectedId={selectedId} isolated={isolated} legacyBusiness={legacyBusiness}/></div>
    <div className="flex min-h-screen flex-col md:pl-(--sidebar-w) print:pl-0">
      <header data-slot="app-header" className="sticky top-0 z-20 flex h-14 print:hidden items-center justify-between gap-0.5 border-b border-border/60 bg-background/90 px-1 sm:gap-2 sm:px-4 backdrop-blur">
        <div className="flex items-center gap-1 sm:gap-2"><MobileSidebar switcher={switcher} shops={shops} selectedId={selectedId} isolated={isolated} legacyBusiness={legacyBusiness}/><div className="hidden sm:block"><AppTitle/></div>
          {!overview&&!access&&!state.view.lostShared&&available.some(shop=>!shop.archivedAt)&&<Suspense fallback={null}><DriveNotice workspaceId={session.workspaceId}/></Suspense>}
        </div>
        <div className="flex items-center gap-0 sm:gap-1">{!overview&&<CommandPalette allowed={allowed} selectedId={selectedId} legacyBusiness={legacyBusiness}/>}{selectedShop&&<HeaderPanels/>}<div className="hidden min-[390px]:block"><ThemeToggle/></div><HeaderAccount profile={profile}/></div>
      </header>
      <main className="flex-1 p-4 md:p-6 print:p-0">{children}</main>
    </div>
  </div></TooltipProvider>;
}
export function DashboardShell({children,ownerOnly=false,overview}:{children:ReactNode;ownerOnly?:boolean;overview?:Overview}){
  return <Suspense fallback={<div className="flex min-h-screen gap-4 p-4"><Skeleton className="hidden h-[95vh] w-60 md:block"/><div className="flex-1 space-y-4"><Skeleton className="h-12"/><Skeleton className="h-64"/></div></div>}><Shell ownerOnly={ownerOnly} overview={overview}>{children}</Shell></Suspense>;
}
