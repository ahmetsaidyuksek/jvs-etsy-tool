import {Suspense} from "react";
import Link from "next/link";
import {ArrowLeft,Users} from "lucide-react";
import {requireAccountSession} from "@/lib/auth";
import {getLocale} from "@/lib/i18n/server";
import {labels} from "@/lib/team/labels";
import {onlineStaff} from "@/lib/team/presence";
import {currentShopState} from "@/lib/etsy/shop-view";
import {AutoRefresh} from "@/components/presence";

const copy={
  en:["Other members active in the last 3 minutes in shops you manage. Updates every 45 seconds.","No other members are active right now.","Last active"],
  tr:["Yönettiğin mağazalarda son 3 dakikada etkin olan diğer ekip üyeleri. 45 saniyede bir yenilenir.","Şu anda başka aktif ekip üyesi yok.","Son etkinlik"],
  de:["Andere Mitglieder, die in den letzten 3 Minuten in deinen Shops aktiv waren. Aktualisierung alle 45 Sekunden.","Zurzeit sind keine anderen Mitglieder aktiv.","Zuletzt aktiv"],
};
type Props={searchParams:Promise<{manage?:string|string[]}>};
async function Content({searchParams}:Props){
  const session=await requireAccountSession();
  const locale=await getLocale(),d=labels[locale];
  const [hint,empty,last]=copy[locale];
  const {view}=await currentShopState(session);
  const manage=view.shared?.shopRecordId??null;
  const requested=(await searchParams).manage;
  if(view.lostShared || (view.shared && !view.shared.isAdmin) || (requested!==undefined && requested!==manage))return <p className="p-6">{d.locked}</p>;
  const data=Array.isArray(manage)?null:await onlineStaff(session,manage).catch(()=>null);
  if(!data || Array.isArray(manage))return <p className="p-6">{d.locked}</p>;
  return <div className="mx-auto max-w-4xl space-y-5 text-sm">
    <AutoRefresh/>
    <Link className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground" href={manage?"/team?manage="+encodeURIComponent(manage):"/team"}><ArrowLeft size={16}/>{d.title} · {data.shop??session.workspaceName}</Link>
    <header className="space-y-2"><h1 className="flex items-center gap-3 text-2xl font-semibold">{d.onlineTeam}
      <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-sm text-emerald-700 dark:text-emerald-300">{data.people.length}</span></h1>
      <p className="text-muted-foreground">{hint}</p></header>
    <ul className="divide-y rounded-xl border bg-card">
      {!data.people.length&&<li className="flex flex-col items-center gap-3 p-12 text-center text-muted-foreground"><Users size={24}/>{empty}</li>}
      {data.people.map(p=><li key={p.email} className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-3"><span className="size-2 shrink-0 rounded-full bg-emerald-500"/>
          <div className="break-all"><p className="font-medium">{p.name||p.email}</p>
          {p.name&&<p className="text-muted-foreground">{p.email}</p>}</div></div>
        <div><p>{p.shop} · {p.role??d.custom}</p><p className="text-xs text-muted-foreground">{last} <time dateTime={p.last.toISOString()}>{p.last.toISOString().slice(11,19)} UTC</time></p></div>
      </li>)}
    </ul>
  </div>;
}
export default function Page(props:Props){return <Suspense><Content {...props}/></Suspense>}
