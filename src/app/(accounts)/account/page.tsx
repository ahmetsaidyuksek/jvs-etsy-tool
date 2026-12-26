import {ChangeEmail} from "./change-email";
import {browserAccounts} from "@/lib/auth/browser-accounts";
import {ownerLabels} from "@/lib/i18n/dictionaries/owner-workspace";
import { SettingsTabs } from "@/components/settings-tabs";
import { AccountDrive } from "@/app/(dashboard)/settings/dashboard-drive";
import Link from "next/link";
import { Suspense } from "react";
import { BadgeCheck, Fingerprint, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { requireAccountSession } from "@/lib/auth";
import { canSetFirstPassword } from "@/lib/auth/store";
import { accountLabel } from "@/lib/auth/profile";
import { getT } from "@/lib/i18n/server";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileAvatar } from "@/components/account-menu";
import { AccountPasswordForm,ProfileForm,SignOut } from "./account-form";

async function Content({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const session=await requireAccountSession();const {t,locale}=await getT();const sp=await searchParams;
 const owner=session.role==="owner";
 if(owner && (sp.drive==="1" || sp.gconnected==="1" || typeof sp.gerror==="string")){
   return <div className="mx-auto w-full max-w-6xl space-y-6">
     <SettingsTabs active="drive" owner={owner}/>
     <AccountDrive params={sp}/>
   </div>;
 }
 const accounts=await browserAccounts(session);
 const profile={firstName:session.firstName,lastName:session.lastName,displayName:session.displayName,email:session.email};
 const flash=sp.profile==="saved"?t("authAccount.profileSaved"):sp.password==="changed"?t("authAccount.passwordChanged"):null;
 return <div className="mx-auto w-full max-w-6xl space-y-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 duration-300">
  <SettingsTabs active="account" owner={owner}/>
  {flash&&<p role="status" className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"><BadgeCheck className="size-5 text-primary"/>{flash}</p>}
  <Card className="overflow-hidden"><CardContent className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pt-6">
   <div className="flex min-w-0 items-center gap-3">
    <ProfileAvatar profile={profile} className="size-12 rounded-2xl text-xl sm:size-16"/>
    <div className="min-w-0">
     <h2 className="truncate text-xl font-semibold">{accountLabel(profile)}</h2>
     <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="break-all text-sm text-muted-foreground">{session.email}</span>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
       <ShieldCheck className="size-3.5"/>{session.emailVerified?t("authAccount.verified"):t("authAccount.unverified")}
      </span>
     </div>
    </div>
   </div>
   <div className="flex shrink-0 flex-wrap items-center gap-2">
    <Link href="/account/sessions" prefetch={false} className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted"><Fingerprint className="size-4"/>{ownerLabels[locale].sessions}</Link>
    <SignOut accounts={accounts}/>
   </div>
  </CardContent></Card>
  <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2">
   <Card><CardHeader><CardTitle className="flex items-center gap-2"><UserRound className="size-5 text-primary"/>{t("authAccount.personalDetails")}</CardTitle><CardDescription>{t("authAccount.personalDescription")}</CardDescription></CardHeader><CardContent className="flex flex-1 flex-col">
    <ProfileForm firstName={session.firstName} lastName={session.lastName}>
     <ChangeEmail email={session.email} revision={accounts.revision} hasPassword={session.hasPassword}/>
    </ProfileForm>
   </CardContent></Card>
   <Card><CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-5 text-primary"/>{t(session.hasPassword?"authAccount.changePassword":"authAccount.setPassword")}</CardTitle><CardDescription>{t("authAccount.passwordDescription")}</CardDescription></CardHeader><CardContent className="flex flex-1 flex-col">{session.hasPassword||canSetFirstPassword(session)?<AccountPasswordForm hasPassword={session.hasPassword}/>:<p className="text-sm text-muted-foreground">{t("authAccount.reauthGoogle")}</p>}</CardContent></Card>
  </div>
 </div>;
}
export default function AccountPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){return <Suspense fallback={<Skeleton className="h-96 w-full max-w-[1200px]"/>}><Content searchParams={searchParams}/></Suspense>;}
