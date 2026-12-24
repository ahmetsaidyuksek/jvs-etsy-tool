import { Suspense } from "react";
import { connection } from "next/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { isAuthConfigured } from "@/lib/session-token";
import { LanguageSwitch } from "@/components/language-switch";
import { LoginForm } from "./login-form";

async function LoginBody() {
  await connection(); // ortam değişkenleri istek anında okunsun
  const { t } = await getT();
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">{t("login.title")}</CardTitle>
        <CardDescription>{t("app.title")}</CardDescription>
      </CardHeader>
      <CardContent>
        {isAuthConfigured() ? (
          <LoginForm />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {t("login.configMissing")}
          </p>
        )}
        <div className="mt-4 flex justify-end"><LanguageSwitch compact /></div>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Suspense fallback={<div className="h-48 w-full max-w-sm" />}>
        <LoginBody />
      </Suspense>
    </main>
  );
}
