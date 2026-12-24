import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "@/components/ui/navigation-link";
import { Store, LayoutDashboard, Settings, LogOut } from "lucide-react";
import { requireAccountSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { logoutAction } from "@/app/login/actions";

async function Workspace() {
  const session = await requireAccountSession();
  if (session.legacyAccess) redirect("/");
  const { t } = await getT();
  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div>
        <p className="text-sm text-muted-foreground">{t("workspace.workspace")}</p>
        <h1 className="text-3xl font-semibold tracking-tight">{session.workspaceName}</h1>
        <p className="text-muted-foreground mt-1">{t("workspace.welcome")}</p>
      </div>
      <div className="flex gap-2">
        <Link href="/settings/account" className={buttonVariants({ variant:"outline" })}><Settings />{t("authAccount.title")}</Link>
        <form action={logoutAction}><Button type="submit" variant="ghost"><LogOut />{t("header.logout")}</Button></form>
      </div>
    </div>
    <div className="grid sm:grid-cols-2 gap-4">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Store className="text-primary size-5" />{t("workspace.stores")}</CardTitle><CardDescription>{t("workspace.noStores")}</CardDescription></CardHeader>
        <CardContent><p className="text-3xl font-semibold tabular-nums">0</p><p className="mt-2 text-sm text-muted-foreground">{t("workspace.connectLater")}</p></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><LayoutDashboard className="text-primary size-5" />{t("workspace.privateWorkspace")}</CardTitle><CardDescription>{t("workspace.privateDescription")}</CardDescription></CardHeader>
        <CardContent><p className="text-sm text-muted-foreground">{t("workspace.nextStep")}</p></CardContent>
      </Card>
    </div>
  </div>;
}
export default function WorkspacePage() {
  return <Suspense fallback={<Skeleton className="h-72 w-full" />}><Workspace /></Suspense>;
}
