import { Suspense } from "react";
import { connection } from "next/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isAuthConfigured } from "@/lib/session-token";
import { LoginForm } from "./login-form";

async function LoginBody() {
  await connection(); // ortam değişkenleri istek anında okunsun
  if (!isAuthConfigured()) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Sunucu yapılandırması eksik: APP_PASSWORD ve SESSION_SECRET ayarlanmalı.
      </p>
    );
  }
  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Giriş Yap</CardTitle>
          <CardDescription>Etsy Listeleme Aracı</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<div className="h-28" />}>
            <LoginBody />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
