import { Suspense } from "react";
import Image from "next/image";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { isAuthConfigured } from "@/lib/session-token";
import { canRegister } from "@/lib/auth/store";
import { getSession } from "@/lib/auth";
import { browserAccounts } from "@/lib/auth/browser-accounts";
import { BrowserAccountList } from "@/components/browser-accounts";
import { browserLabels } from "@/lib/i18n/dictionaries/browser-accounts";
import Link from "next/link";
import { getGoogleAuthConfig } from "@/lib/auth/google";
import { LanguageSwitch } from "@/components/language-switch";
import { Skeleton } from "@/components/ui/skeleton";
import { LoginForm } from "./login-form";
import { EmailFlowForm } from "./email-flow-form";
import { needsEmailVerification, requiresEmailVerification } from "@/lib/auth/email-policy";

type AuthProps = { registration?: boolean; emailFlow?: "verify"|"reset"; query?: Promise<{add?:string;next?:string}> };
export async function AuthBody({ registration = false, emailFlow, query }: AuthProps) {
  await connection();
  const { t, locale } = await getT();
  const params = await query;
  const labels = browserLabels[locale];
  const adding = params?.add === "1";
  let ready = isAuthConfigured(), signup = false;
  let destination: string | null = null, email: string | undefined;
  if (ready) {
    try {
      const [session, open] = await Promise.all([getSession(), canRegister()]);
      email = session?.email;
      if(emailFlow==="verify") destination=!session?"/login":needsEmailVerification(session)?null:session.legacyAccess?"/":"/workspace";
      else if(emailFlow==="reset") destination=requiresEmailVerification()?null:"/login";
      else destination = session ? (needsEmailVerification(session)?"/verify-email":adding ? null :session.legacyAccess ? "/" : "/workspace") : null;
      signup = open || !!(await cookies()).get("team-invitation")?.value;
    } catch { ready = false; }
  }
  if (destination) redirect(destination);
  const accounts = ready ? await browserAccounts(await getSession()) : null;
  return <main className="grid min-h-svh lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
    <section data-slot="auth-hero" className="hidden lg:flex flex-col justify-between bg-[#142331] px-10 xl:px-16 py-10 text-[#fff8ec] overflow-hidden">
      <div className="flex items-center gap-3 text-sm font-semibold tracking-wide">
        <span className="flex size-9 items-center justify-center rounded-xl bg-[#f7a855] text-[#142331] font-bold">JV</span>
        {t("app.title")}
      </div>
      <div className="mx-auto w-full max-w-2xl py-6">
        <div className="max-w-xl">
          <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[#6ed3b6]">Print on demand</span>
          <h1 className="mt-3 text-3xl xl:text-4xl font-semibold tracking-tight">{t("login.heroTitle")}</h1>
          <p className="mt-2 text-sm xl:text-base text-[#cbd8df]">{t("login.heroDescription")}</p>
        </div>
        <picture data-slot="auth-artwork" className="mt-5 block mx-auto max-w-[520px] rounded-[32px] overflow-hidden">
          <source media="(prefers-reduced-motion: reduce)" srcSet="/auth/pod-workflow-still.png" />
          <Image src="/auth/pod-workflow.gif" alt={t("login.podAlt")} width={640} height={640} unoptimized loading="eager" className="w-full h-auto"/>
        </picture>
      </div>
      <div className="text-xs text-[#9bb0bb]">{t("login.heroFooter")}</div>
    </section>
    <section data-slot="auth-panel" className="flex min-h-svh flex-col bg-background">
      <header className="flex items-center justify-between gap-2 px-6 sm:px-10 py-5">
        <p className="text-sm font-semibold lg:text-muted-foreground">{t("app.title")}</p>
        <LanguageSwitch compact />
      </header>
      <div className="flex flex-1 items-center justify-center px-5 sm:px-10 py-8">
        <Card className="w-full max-w-md border-0 shadow-none bg-transparent">
          <CardHeader className="px-0 gap-2">
            <CardTitle className="text-3xl font-semibold tracking-tight">{emailFlow==="verify"?t("login.verifyTitle"):emailFlow==="reset"?t("login.resetTitle"):registration ? t("login.registerTitle") : adding ? labels.add : t("login.title")}</CardTitle>
            <CardDescription className="text-base">{emailFlow==="verify"?t("login.verifyDescription"):emailFlow==="reset"?t("login.resetDescription"):adding ? labels.trusted : registration ? t("login.registerDescription") : t("login.welcomeBack")}</CardDescription>
            {adding && accounts?.current && <Link href="/account/browser" className="text-sm text-primary hover:underline">← {labels.back}</Link>}
          </CardHeader>
          <CardContent className="px-0 pt-2">
            {accounts && !registration && !emailFlow && (!adding || params?.next==="/invitation") && <BrowserAccountList accounts={accounts} compact invitation={params?.next==="/invitation"}/>}
            {accounts ? emailFlow?<EmailFlowForm revision={accounts.revision} mode={emailFlow} email={email}/>:<LoginForm revision={accounts.revision} registration={registration} registrationOpen={signup} googleConfigured={!!getGoogleAuthConfig()} otpRequired={requiresEmailVerification()} /> :
              <p role="alert" className="text-sm text-destructive">{t("login.configMissing")}</p>}
          </CardContent>
        </Card>
      </div>
    </section>
  </main>;
}
export function AuthScreen(props:AuthProps) {
  return <Suspense fallback={<main className="grid min-h-svh lg:grid-cols-2"><div className="hidden lg:block bg-[#142331]" /><div className="flex items-center justify-center p-6"><Skeleton className="h-80 w-full max-w-md rounded-xl" /></div></main>}><AuthBody {...props} /></Suspense>;
}
