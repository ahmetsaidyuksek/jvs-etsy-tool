import Image from "next/image";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { toDataURL } from "qrcode";
import { ShieldCheck } from "lucide-react";
import { LanguageSwitch } from "@/components/language-switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { authenticator, CHALLENGE_COOKIE, challengeView } from "@/lib/auth/mfa";
import { ChallengeForm } from "./challenge-form";
import { challengeRevision } from "@/lib/auth/browser-accounts";
import { browserLabels } from "@/lib/i18n/dictionaries/browser-accounts";
import { getSession } from "@/lib/auth";

import { authStages } from "@/lib/i18n/dictionaries/auth-stages";

type Props = { searchParams: Promise<{ recovery?: string }> };
async function ChallengeBody({ searchParams }: Props) {
  await connection();
  const { t,locale } = await getT();
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  const view = await challengeView(token);
  const active = await getSession();
  if (!view) redirect(active ? "/login?add=1&challenge=expired" : "/login?challenge=expired");
  const labels = authStages[locale];
  const recovery = view.stage === "login" && (await searchParams).recovery === "1";
  const stage = recovery ? (view.recoveryVerified ? "backup" : "recovery") : view.stage;
  const qr = view.stage === "setup" ? await toDataURL(authenticator(view.secret, view.email).toString(), { width: 240, margin: 4 }) : null;
  return <main className="min-h-svh bg-muted/40 px-5 py-6">
    <header className="mx-auto flex max-w-4xl justify-between items-center gap-2 text-sm font-semibold">
      {t("app.title")} <LanguageSwitch compact />
    </header>
    <Card className="mx-auto my-8 max-w-md">
      <CardHeader className="gap-3">
        <ShieldCheck className="size-8 text-primary" />
        <CardTitle className="text-2xl">{recovery ? labels.recover : t(view.stage === "email" ? "login.verifyTitle" : view.stage === "setup" ? "login.mfaSetup" : "login.mfaLogin")}</CardTitle>
        <CardDescription className="break-words">{view.email}</CardDescription>
        <p className="text-sm">{stage === "recovery" ? labels.requirements : stage === "backup" ? t("login.mfaRecoverHint") : t(view.stage === "email" ? "login.verifyDescription" : view.stage === "setup" ? "login.mfaSetupHint" : "login.mfaLoginHint")}</p>
      </CardHeader>
      <CardContent className="space-y-5">
        <ChallengeForm key={stage} revision={await challengeRevision()} stage={stage}>
          {view.stage === "setup" && qr && <>
            <Image src={qr} alt={t("login.mfaSetup")} width={216} height={216} unoptimized className="mx-auto rounded-lg" />
            <details className="text-sm">
              <summary className="cursor-pointer">{t("login.mfaManual")}</summary>
              <code className="mt-2 block break-all rounded bg-muted p-2 select-all">{view.secret}</code>
            </details>
            <div className="space-y-2 rounded-lg bg-muted p-3">
              <h2 className="font-semibold">{t("login.mfaCodes")}</h2>
              <p className="text-sm text-muted-foreground">{t("login.mfaCodesHint")}</p>
              <pre className="text-sm leading-6 select-all">{view.codes.join("\n")}</pre>
            </div>
          </>}
        </ChallengeForm>
        <Link href={active?"/account/browser":"/login"} className="block text-center text-sm hover:underline">{active?browserLabels[locale].back:t("login.backToLogin")}</Link>
      </CardContent>
    </Card>
  </main>;
}

export default function AuthenticatePage(props: Props) {
  return <Suspense><ChallengeBody {...props} /></Suspense>;
}
