import { SettingsTabs } from "@/components/settings-tabs";
import { AccountDrive } from "@/app/(dashboard)/settings/dashboard-drive";
import { readPhone } from "@/lib/auth/contact";
import { EndSession } from "./sessions/end-session";
import Link from "next/link";
import { accountSessionsText } from "@/lib/i18n/dictionaries/account-sessions";
import { browserLabels } from "@/lib/i18n/dictionaries/browser-accounts";
import { Suspense } from "react";
import { BadgeCheck, Fingerprint, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { requireAccountSession } from "@/lib/auth";
import { canSetFirstPassword } from "@/lib/auth/store";
import { accountLabel } from "@/lib/auth/profile";
import { getT } from "@/lib/i18n/server";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileAvatar } from "@/components/account-menu";
import { AccountPasswordForm,ProfileForm } from "./account-form";

async function Content({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const session=await requireAccountSession();const {t,locale}=await getT();const sp=await searchParams;
 const owner=session.role==="owner";
 if(owner && (sp.drive==="1" || sp.gconnected==="1" || typeof sp.gerror==="string")){
   return <div className="mx-auto w-full max-w-6xl space-y-6">
     <SettingsTabs active="drive" owner={owner}/>
     <AccountDrive params={sp}/>
   </div>;
 }
 const profile={firstName:session.firstName,lastName:session.lastName,displayName:session.displayName,email:session.email};
 const flash=sp.profile==="saved"?t("authAccount.profileSaved"):sp.password==="changed"?t("authAccount.passwordChanged"):null;
 return <div className="mx-auto w-full max-w-6xl space-y-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 duration-300">
  <SettingsTabs active="account" owner={owner}/>
  {flash&&<p role="status" className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"><BadgeCheck className="size-5 text-primary"/>{flash}</p>}
  <Card className="overflow-hidden"><CardContent className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-6">
   <div className="flex items-center gap-4 min-w-0"><ProfileAvatar profile={profile} className="size-16 rounded-2xl text-xl"/><div className="min-w-0"><h2 className="truncate text-xl font-semibold">{accountLabel(profile)}</h2><p className="break-all text-sm text-muted-foreground">{session.email}</p></div></div>
   <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary"><ShieldCheck className="size-4"/>{session.emailVerified?t("authAccount.verified"):t("authAccount.unverified")}</span>
  </CardContent></Card>
  <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
   <Card><CardHeader><CardTitle className="flex items-center gap-2"><UserRound className="size-5 text-primary"/>{t("authAccount.personalDetails")}</CardTitle><CardDescription>{t("authAccount.personalDescription")}</CardDescription></CardHeader><CardContent><ProfileForm phone={await readPhone(session)} firstName={session.firstName} lastName={session.lastName} email={session.email}/></CardContent></Card>
   <Card><CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-5 text-primary"/>{t(session.hasPassword?"authAccount.changePassword":"authAccount.setPassword")}</CardTitle><CardDescription>{t("authAccount.passwordDescription")}</CardDescription></CardHeader><CardContent>{session.hasPassword||canSetFirstPassword(session)?<AccountPasswordForm hasPassword={session.hasPassword}/>:<p className="text-sm text-muted-foreground">{t("authAccount.reauthGoogle")}</p>}</CardContent></Card>
  </div>
  <Card><CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pt-6"><div className="space-y-1"><h3 className="flex items-center gap-2 font-semibold"><Fingerprint className="size-5 text-primary"/>{t("authAccount.sessions")}</h3><p className="text-sm text-muted-foreground">{t("authAccount.sessionDescription")}</p></div><div className="flex flex-wrap items-center gap-3">
     <Link href="/account/browser" prefetch={false} className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">{browserLabels[locale].manage}</Link>
     <Link href="/account/sessions" prefetch={false} className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
       {accountSessionsText[locale].open}
     </Link>
     <EndSession locale={locale} target="all" label={t("authAccount.logoutAll")}/>
   </div></CardContent></Card>
 </div>;
}
export default function AccountPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){return <Suspense fallback={<Skeleton className="h-96 w-full max-w-[1200px]"/>}><Content searchParams={searchParams}/></Suspense>;}
