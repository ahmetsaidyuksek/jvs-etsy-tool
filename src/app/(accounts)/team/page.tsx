import {Suspense} from "react";
import {redirect} from "next/navigation";
import {requireAccountSession} from "@/lib/auth";
import {getLocale} from "@/lib/i18n/server";
import {labels} from "@/lib/team/labels";
import {currentShopState} from "@/lib/etsy/shop-view";
import {dashboard} from "@/lib/team/dashboard";
import {Team} from "./team";
import {TeamHeader,teamHref} from "./navigation";
import {activityPage,type TeamSearch} from "@/lib/team/activity";

type Props = {searchParams:Promise<TeamSearch>};

async function Content({searchParams}:Props) {
  const session = await requireAccountSession();
  const locale = await getLocale();
  const d = labels[locale];
  if(session.role !== "owner" || !session.emailVerified || !session.mfaVerifiedAt)
    return <p className="p-6">{d.locked}</p>;
  const query=await searchParams;
  const {view}=await currentShopState(session);
  const manage=view.shared?.shopRecordId??null;
  if(view.lostShared || (view.shared && !view.shared.isAdmin) || (query.manage!==undefined && query.manage!==manage))return <p className="p-6">{d.locked}</p>;
  if(Array.isArray(manage))return <p className="p-6">{d.locked}</p>;
  if(query.tab==="online")redirect(teamHref("online",manage));
  const data=await dashboard(session,manage).catch(()=>null);
  if(!data)return <p className="p-6">{d.locked}</p>;
  const tab=query.tab==="roles" || query.tab==="invitations" || query.tab==="activity"?query.tab:"members";
  const activity=tab==="activity" ? await activityPage(session,locale,query,manage) : null;
  return <div className="mx-auto max-w-6xl space-y-6 text-sm">
    <TeamHeader locale={locale} manage={manage} active={tab} name={manage ? data.shops[0]?.name ?? d.atShop : session.workspaceName}/>
    <Team key={(manage??session.workspaceId)+":"+tab} data={data} locale={locale} activity={activity} tab={tab} initialShop={typeof query.shop==="string" ? query.shop : undefined}/>
  </div>;
}

export default function Page(props:Props) {
  return <Suspense><Content {...props}/></Suspense>;
}
