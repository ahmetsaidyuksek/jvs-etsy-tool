import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { isAuthConfigured } from "@/lib/session-token";
import { getOwner } from "@/lib/auth/store";
import { getSession } from "@/lib/auth";
import { getGoogleAuthConfig } from "@/lib/auth/google";
import { LanguageSwitch } from "@/components/language-switch";
import { Skeleton } from "@/components/ui/skeleton";
import { LoginForm } from "./login-form";

async function LoginBody() {
  await connection();
  const { t } = await getT();
  let setup = false;
  let ready = isAuthConfigured();
  let hasSession = false;
  if (ready) {
    try {
      const [owner, session] = await Promise.all([getOwner(), getSession()]);
      hasSession = !!session;
      setup = !owner;
      if (setup && !process.env.APP_PASSWORD) ready = false;
    } catch { ready = false; }
  }
  if (hasSession) redirect("/");
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">{setup && ready ? t("login.setupTitle") : t("login.title")}</CardTitle>
        <CardDescription>{setup && ready ? t("login.setupDescription") : t("app.title")}</CardDescription>
      </CardHeader>
      <CardContent>
        {ready ? <LoginForm setup={setup} googleConfigured={!!getGoogleAuthConfig()} /> :
          <p role="alert" className="text-sm text-destructive">{t("login.configMissing")}</p>}
        <div className="mt-4 flex justify-end"><LanguageSwitch compact /></div>
      </CardContent>
    </Card>
  );
}
export default function LoginPage() {
  return <main className="flex min-h-screen items-center justify-center bg-background p-4">
    <Suspense fallback={<Skeleton className="h-80 w-full max-w-sm rounded-xl" />}><LoginBody /></Suspense>
  </main>;
}
