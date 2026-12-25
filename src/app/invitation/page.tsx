import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { getLocale } from "@/lib/i18n/server";
import { inviteCookie, reviewInvitation } from "@/lib/team/invite";
import { labels } from "@/lib/team/labels";
import {Mail} from "lucide-react";
import {teamUI} from "@/lib/i18n/dictionaries/team-ui";
import {InvitationSummary} from "./summary";
import { Button } from "@/components/ui/button";
import { Entry } from "./entry";
import { respond } from "./actions";

async function Review({failed}:{failed:boolean}) {
  const session = await getSession();
  const locale = await getLocale();
  const d = labels[locale],t=teamUI[locale];
  const token = (await cookies()).get(inviteCookie)?.value;
  if(!session) return <>
    <p>{d.instruction}</p>
    <div className="flex flex-wrap gap-3">
      <Button nativeButton={false} render={<Link href="/login?next=/invitation"/>}>{d.login}</Button>
      <Button nativeButton={false} variant="outline" render={<Link href="/register?next=/invitation"/>}>{d.register}</Button>
    </div>
  </>;
  const invitation = session.emailVerified && session.mfaVerifiedAt && !failed
    ? await reviewInvitation(token,session.email).catch(()=>null) : null;
  if(!invitation) return <>
    <p>{d.invalid}</p>
    <p>{session.email}</p>
    <Button nativeButton={false} render={<Link href="/login?add=1&next=/invitation"/>}>{d.switchUser}</Button>
  </>;
  const {name,rows,shops,templates,id,expiresAt} = invitation;
  return <>
    <section className="space-y-1.5">
      <h2 className="break-words text-xl font-semibold">{name}</h2>
      <p className="break-all text-muted-foreground">{session.email}</p>
    </section>
    <InvitationSummary locale={locale} rows={rows} shops={shops} templates={templates}/>
    {rows.some(row=>row.roleId==="fixed:admin") && <p className="font-medium">{t.adminNote}</p>}
    <p className="text-xs text-muted-foreground">{d.expires} <time dateTime={expiresAt.toISOString()}>{expiresAt.toLocaleString(locale,{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"})} UTC</time></p>
    <form action={respond} className="flex flex-wrap items-center gap-2 border-t pt-4">
      <input type="hidden" name="id" value={id}/>
      <Button className="h-10 px-4" name="decision" value="accepted" type="submit">{d.accept}</Button>
      <Button name="decision" value="declined" type="submit" variant="outline">{d.decline}</Button>
    </form>
  </>;
}

type Params = Promise<{error?:string}>;
async function Invitation({searchParams}:{searchParams:Params}) {
  const locale=await getLocale();
  const d=labels[locale];
  return <main className="mx-auto my-6 max-w-xl px-4 text-sm sm:my-16">
    <div className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
      <h1 className="flex items-center gap-2 font-semibold text-muted-foreground">
        <Mail className="size-4"/>{teamUI[locale].acceptTitle}
      </h1>
    <Entry loading={d.loading} error={d.error}><Review failed={!!(await searchParams).error}/></Entry>
    </div>
  </main>;
}
export default function Page({searchParams}:{searchParams:Params}) {
  return <Suspense><Invitation searchParams={searchParams}/></Suspense>;
}
