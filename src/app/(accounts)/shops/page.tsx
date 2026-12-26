import { SettingsTabs } from "@/components/settings-tabs";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { WorkspaceLinks } from "@/components/workspace-links";
import { Suspense } from "react";
import { Check, Archive, CheckCircle2, Plus, ShieldCheck, Store } from "lucide-react";
import { requireAccountSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { currentShopState } from "@/lib/etsy/shop-view";
import { ShopCardSelect } from "./select-shop-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ShopActions } from "./shop-actions";
import type { TranslationKey } from "@/lib/i18n/types";

const errors:Record<string,TranslationKey>={
  config:"st.conn.errConfig",denied:"st.conn.errDenied",state:"st.conn.errState",exchange:"st.conn.errExchange",
  noShop:"st.conn.errNoShop",shopMismatch:"shops.wrongShop",shopUnknown:"st.conn.errShopUnknown",connectionChanged:"st.conn.errConnectionChanged",
  alreadyConnected:"shops.alreadyConnected",unavailable:"shops.unavailable",forbidden:"shops.unavailable",invalidIdentity:"shops.wrongShop",
};
type Params=Promise<Record<string,string|string[]|undefined>>;
async function ShopsContent({searchParams}:{searchParams:Params}) {
  const session=await requireAccountSession(),{t}=await getT(),params=await searchParams;
  const [{view},shops]=await Promise.all([currentShopState(session),listWorkspaceShops(session)]);
  const active=shops.filter(s=>!s.archivedAt),archived=shops.filter(s=>s.archivedAt);
  const selected=params.view==="manage"?undefined:typeof params.shop==="string"?shops.find(s=>s.id===params.shop):shops.find(s=>s.id===view.selectedId&&!s.archivedAt);
  const displayed=selected?[selected]:[...active,...archived];
  const error=typeof params.error==="string"?(Object.hasOwn(errors,params.error)?errors[params.error]:"st.conn.errGeneric"):null;
  return <div className="mx-auto w-full max-w-6xl space-y-6">
    <SettingsTabs active="shops" owner={session.role==="owner"}/>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">{session.workspaceName}</p>
        <h2 className="text-xl font-semibold tracking-tight">{selected?selected.name??"#"+selected.etsyShopId:t("shops.manage")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("shops.description")}</p>
      </div>
      <div className="flex flex-wrap gap-2" id="add-shop">
        {selected&&<Button nativeButton={false} variant="outline" render={<a href="/shops?view=manage"/>}><Store/>{t("shops.manage")}</Button>}
        <Button nativeButton={false} render={<a href="/api/etsy/connect?mode=manage"/>}><Plus/>{t("shops.add")}</Button>
      </div>
    </div>
    <WorkspaceLinks hideShops/>
    {params.unavailable==="1"&&<div role="status" className="flex gap-2 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm"><ShieldCheck className="size-5 shrink-0 text-primary"/>{t("shops.scopeNotice")}</div>}
    {params.connected==="1"&&<div role="status" className="flex gap-2 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm"><CheckCircle2 className="size-5 shrink-0 text-primary"/>{t("shops.connectedSuccess")}</div>}
    {error&&<div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm">{t(error)}</div>}
    <div className="grid gap-3 sm:grid-cols-3">
      {[
        {label:t("shops.all"),count:shops.length,icon:Store},
        {label:t("shops.connected"),count:active.length,icon:CheckCircle2},
        {label:t("shops.archived"),count:archived.length,icon:Archive},
      ].map(({label,count,icon:Icon})=><Card key={label}><CardContent className="flex items-center gap-3 pt-5"><div className="rounded-xl bg-primary/10 p-2.5 text-primary"><Icon className="size-5"/></div><div><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-semibold tabular-nums">{count}</p></div></CardContent></Card>)}
    </div>
    {!active.length&&!selected&&<Card>
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center"><span className="grid size-16 place-items-center rounded-2xl bg-primary/10 text-primary"><Store className="size-7"/></span><div><h2 className="text-lg font-semibold">{t("shops.firstShop")}</h2><p className="mt-1 max-w-md text-sm text-muted-foreground">{t("shops.firstDescription")}</p></div><Button nativeButton={false} render={<a href="/api/etsy/connect?mode=manage"/>}><Plus/>{t("shops.add")}</Button></CardContent>
    </Card>}
    <div className="grid gap-4 md:grid-cols-2">
      {displayed.map(shop=>{
        const available=!shop.archivedAt&&(shop.source!=="legacy"||session.legacyAccess);
        const current=available&&!view.shared&&shop.id===view.selectedId;
        const label=shop.name??"#"+shop.etsyShopId;
        return <Card key={shop.id} className={"relative isolate transition-colors "+(current?"border-primary bg-primary/5 ring-1 ring-primary/30":available?"hover:border-primary/60 hover:bg-muted/40":"")}>
        {available&&<ShopCardSelect id={shop.id} label={t("shops.choose")+" · "+label} current={current}/>}
        <CardHeader>
          <div className="flex items-start justify-between gap-3"><span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">{current?<Check className="size-5"/>:<Store className="size-5"/>}</span><Badge variant={shop.archivedAt?"secondary":"default"}>{shop.archivedAt?t("shops.archived"):t("shops.connected")}</Badge></div>
          <CardTitle className="mt-2 break-words">{shop.name??"#"+shop.etsyShopId}</CardTitle>
          <CardDescription>Etsy #{shop.etsyShopId}{shop.source==="legacy"?" · "+t("shops.primary"):""}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!available && <p className="text-xs text-muted-foreground">{shop.archivedAt?t("shops.archiveHint"):t("shops.unavailable")}</p>}
          <ShopActions id={shop.id} archived={!!shop.archivedAt}/>
        </CardContent>
      </Card>;})}
    </div>
    <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground"><ShieldCheck className="size-5 shrink-0 text-primary"/><p>{t("shops.securityNote")}</p></div>
  </div>;
}
export default function ShopsPage({searchParams}:{searchParams:Params}) {
  return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><ShopsContent searchParams={searchParams}/></Suspense>;
}
