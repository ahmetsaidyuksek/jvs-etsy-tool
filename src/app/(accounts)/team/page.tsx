import {Suspense} from "react";
import Link from "next/link";
import {requireAccountSession} from "@/lib/auth";
import {getLocale} from "@/lib/i18n/server";
import {labels} from "@/lib/team/labels";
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
  const data = await dashboard(session);
  const activity=query.tab==="activity" ? await activityPage(session,locale,query) : null;
  return <div className="mx-auto max-w-6xl space-y-5 text-sm">
    <header className="flex items-end justify-between gap-4 flex-wrap">
      <div><p className="text-xs tracking-wide text-muted-foreground">{session.workspaceName}</p>
      <h1 className="mt-1 text-2xl font-semibold">{d.title}</h1></div>
      <Link className="underline underline-offset-4" href="/assigned">{d.assigned}</Link>
    </header>
    <Team data={data} locale={locale} activity={activity}/>
  </div>;
}

export default function Page(props:Props) {
  return <Suspense><Content {...props}/></Suspense>;
}
