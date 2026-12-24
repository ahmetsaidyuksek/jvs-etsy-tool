import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { getLocale } from "@/lib/i18n/server";
import { logoutAction } from "@/app/login/actions";
import { inviteCookie, reviewInvitation } from "@/lib/team/invite";
import { labels, permissionName } from "@/lib/team/labels";
import { summarize } from "@/lib/team/scope";
import { Button } from "@/components/ui/button";
import { Entry } from "./entry";
import { respond } from "./actions";

async function Review({failed}:{failed:boolean}) {
  const session = await getSession();
  const locale = await getLocale();
  const d = labels[locale];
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
    <form action={logoutAction}><input type="hidden" name="next" value="/invitation"/><Button>{d.switchUser}</Button></form>
  </>;
  const {name,rows,shops,templates,id,expiresAt} = invitation;
  return <>
    <h2 className="text-lg font-semibold">{name} · {session.email}</h2>
    <p>{d.expires} {expiresAt.toLocaleString(locale,{timeZone:"UTC"})} UTC</p>
    {rows.map(row=><article key={row.shopRecordId} className="rounded-xl border p-4 space-y-2">
      <h3 className="font-semibold">{shops.find(s=>s.id===row.shopRecordId)?.name ?? "#"+shops.find(s=>s.id===row.shopRecordId)?.etsyShopId}</h3>
      <p>{templates.find(t=>t.id===row.roleId)?.name || d.custom} · {row.expiresAt ? new Date(row.expiresAt).toUTCString() : d.permanent}</p>
      <ul>{summarize(row,templates).keys.map(key=><li key={key}>{permissionName(d,key)}</li>)}</ul>
    </article>)}
    <p className="text-muted-foreground">{d.ignore}</p>
    <form action={respond} className="flex flex-wrap gap-2">
      <input type="hidden" name="id" value={id}/>
      <Button name="decision" value="accepted" type="submit">{d.accept}</Button>
      <Button name="decision" value="declined" type="submit" variant="outline">{d.decline}</Button>
    </form>
  </>;
}

type Params = Promise<{error?:string}>;
async function Invitation({searchParams}:{searchParams:Params}) {
  const d = labels[await getLocale()];
  return <main className="mx-auto my-14 max-w-xl space-y-4 rounded-xl border bg-card p-6 text-sm">
    <h1 className="text-2xl font-semibold">{d.reviewInvite}</h1>
    <Entry loading={d.loading} error={d.error}><Review failed={!!(await searchParams).error}/></Entry>
  </main>;
}
export default function Page({searchParams}:{searchParams:Params}) {
  return <Suspense><Invitation searchParams={searchParams}/></Suspense>;
}
