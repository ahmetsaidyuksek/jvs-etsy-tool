import {Suspense} from "react";
import {Users} from "lucide-react";
import {requireAccountSession} from "@/lib/auth";
import {getLocale} from "@/lib/i18n/server";
import {teamUI} from "@/lib/i18n/dictionaries/team-ui";
import {labels} from "@/lib/team/labels";
import {onlineStaff} from "@/lib/team/presence";
import {currentShopState} from "@/lib/etsy/shop-view";
import {AutoRefresh} from "@/components/presence";
import {TeamHeader} from "../navigation";

type Props={searchParams:Promise<{manage?:string|string[]}>};
async function Content({searchParams}:Props){
  const session=await requireAccountSession();
  const locale=await getLocale(),d=labels[locale],t=teamUI[locale];
  const {view}=await currentShopState(session);
  const manage=view.shared?.shopRecordId??null;
  const requested=(await searchParams).manage;
  if(view.lostShared || (view.shared && !view.shared.isAdmin) || (requested!==undefined && requested!==manage))return <p className="p-6">{d.locked}</p>;
  const data=Array.isArray(manage)?null:await onlineStaff(session,manage).catch(()=>null);
  if(!data || Array.isArray(manage))return <p className="p-6">{d.locked}</p>;
  return <div className="mx-auto max-w-6xl space-y-6 text-sm">
    <AutoRefresh/>
    <TeamHeader locale={locale} manage={manage} active="online" name={data.shop??session.workspaceName}/>
    <div className="space-y-1">
      <h2 className="flex items-center gap-3 text-lg font-semibold">{d.onlineTeam}
        <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-300">{data.people.length}</span>
      </h2>
      <p className="text-muted-foreground">{t.liveHint}</p>
    </div>
    <ul className="divide-y rounded-xl border bg-card">
      {!data.people.length&&<li className="flex flex-col items-center gap-3 p-12 text-center text-muted-foreground"><Users size={24}/>{t.offline}</li>}
      {data.people.map(p=><li key={p.email} className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-3"><span className="size-2 shrink-0 rounded-full bg-emerald-500"/>
          <div className="break-all"><p className="font-medium">{p.name||p.email}</p>
          {p.name&&<p className="text-muted-foreground">{p.email}</p>}</div></div>
        <div><p>{p.shop} · {p.role??d.custom}</p><p className="text-xs text-muted-foreground">{t.lastActive} <time dateTime={p.last.toISOString()}>{p.last.toISOString().slice(11,19)} UTC</time></p></div>
      </li>)}
    </ul>
  </div>;
}
export default function Page(props:Props){return <Suspense><Content {...props}/></Suspense>}
