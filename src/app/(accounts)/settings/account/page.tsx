import { Suspense } from "react";
import Link from "@/components/ui/navigation-link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { requireAccountSession } from "@/lib/auth";
import { canLinkGoogle, canSetFirstPassword } from "@/lib/auth/store";
import { getGoogleAuthConfig } from "@/lib/auth/google";
import { getT } from "@/lib/i18n/server";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountPasswordForm } from "./account-form";
import { logoutAllAction, unlinkGoogleAction } from "./actions";

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireAccountSession();
  const { t } = await getT();
  const sp = await searchParams;
  const fresh = canLinkGoogle(session);
  const configured = !!getGoogleAuthConfig();
  const flash = sp.google === "linked" ? t("authAccount.googleLinked") :
    sp.google === "unlinked" ? t("authAccount.googleUnlinked") :
    sp.google === "reauth" ? t("authAccount.reauth") : sp.google ? t("login.googleFailed") :
    sp.password === "changed" ? t("authAccount.passwordChanged") : null;
  return <div className="mx-auto max-w-3xl space-y-5">
    <div className="flex items-start gap-3">
      <Link href={session.legacyAccess ? "/settings" : "/workspace"} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label={t("st.title")}><ArrowLeft /></Link>
      <div><h1 className="text-2xl font-semibold">{t("authAccount.title")}</h1><p className="text-sm text-muted-foreground">{t("authAccount.description")}</p></div>
    </div>
    {flash && <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">{flash}</p>}
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" />{t("authAccount.identity")}</CardTitle><CardDescription>{t("authAccount.accountWorkspace")}</CardDescription></CardHeader>
      <CardContent className="space-y-1"><p className="text-sm text-muted-foreground">{t("login.email")}</p><p className="break-all font-medium">{session.email}</p></CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>{t("authAccount.googleTitle")}</CardTitle><CardDescription>{t("authAccount.googleDescription")}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {session.googleLinked && <p className="break-all text-sm font-medium">{session.googleEmail}</p>}
        {!configured && <p className="text-sm text-muted-foreground">{t("authAccount.googleConfig")}</p>}
        {!fresh && <p className="text-sm text-muted-foreground">{t("authAccount.reauth")}</p>}
        {session.googleLinked ? <form action={unlinkGoogleAction}><Button type="submit" variant="outline" disabled={!fresh || !session.hasPassword}>{t("authAccount.unlinkGoogle")}</Button></form> :
          configured && fresh ? <a href="/api/auth/google/start?mode=link" className={buttonVariants({ variant: "outline" })}>{t("authAccount.linkGoogle")}</a> : <Button type="button" variant="outline" disabled>{t("authAccount.linkGoogle")}</Button>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>{session.hasPassword ? t("authAccount.changePassword") : t("authAccount.setPassword")}</CardTitle><CardDescription>{t("authAccount.passwordDescription")}</CardDescription></CardHeader>
      <CardContent>{session.hasPassword || canSetFirstPassword(session) ? <AccountPasswordForm hasPassword={session.hasPassword} /> : <p className="text-sm text-muted-foreground">{t("authAccount.reauthGoogle")}</p>}</CardContent>
    </Card>
    <Card>
      <CardHeader><CardTitle>{t("authAccount.sessions")}</CardTitle><CardDescription>{t("authAccount.sessionDescription")}</CardDescription></CardHeader>
      <CardContent><form action={logoutAllAction}><Button type="submit" variant="outline">{t("authAccount.logoutAll")}</Button></form></CardContent>
    </Card>
  </div>;
}
export default function AccountPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<Skeleton className="mx-auto h-96 w-full max-w-3xl" />}><Content searchParams={searchParams} /></Suspense>;
}
