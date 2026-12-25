import {Suspense} from "react";
import Link from "next/link";
import {requireAccountSession} from "@/lib/auth";
import {getLocale} from "@/lib/i18n/server";
import {labels} from "@/lib/team/labels";
import {currentShopState} from "@/lib/etsy/shop-view";
import {getT} from "@/lib/i18n/server";
import {dashboard} from "@/lib/team/dashboard";
import {Team} from "./team";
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
  const {t}=await getT();
  if(Array.isArray(manage))return <p className="p-6">{d.locked}</p>;
  const data=await dashboard(session,manage).catch(()=>null);
  if(!data)return <p className="p-6">{d.locked}</p>;
  const activity=query.tab==="activity" ? await activityPage(session,locale,query,manage) : null;
  return <div className="mx-auto max-w-6xl space-y-5 text-sm">
    <header className="flex items-end justify-between gap-4 flex-wrap">
      <div><p className="text-xs tracking-wide text-muted-foreground">{manage?data.shops[0]?.name:session.workspaceName}</p>
      <h1 className="mt-1 text-2xl font-semibold">{d.title}</h1></div>
      <Link className="underline underline-offset-4" href="/">{t("nav.items.home")}</Link>
    </header>
    <Team key={manage??session.workspaceId} data={data} locale={locale} activity={activity}/>
  </div>;
}

export default function Page(props:Props) {
  return <Suspense><Content {...props}/></Suspense>;
}
