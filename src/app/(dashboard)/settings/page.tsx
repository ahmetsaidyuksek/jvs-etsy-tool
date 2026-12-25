import {redirect} from "next/navigation";
import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { Suspense } from "react";
import Link from "@/components/ui/navigation-link";
import { Button } from "@/components/ui/button";
import { Store } from "lucide-react";

import { requireAccountSession } from "@/lib/auth";
import { getShopApi } from "@/lib/etsy/scoped-shop";
import { selectedConnectionStatus,readManagedSettings } from "@/lib/etsy/shop-settings";
import { SettingsShopChooser } from "./shop-chooser";
import { currentShopState } from "@/lib/etsy/shop-view";
import type { AuthSession } from "@/lib/auth/store";
import { processingLabel } from "@/lib/etsy/processing";
import { Skeleton } from "@/components/ui/skeleton";
import { getEtsy } from "@/lib/etsy";
import { WorkspaceShopError, WORKSPACE_SHOP_ERROR_KEYS } from "@/lib/workspace";
import { flattenTaxonomy, whoMadeLabelT, whenMadeLabelT, type Option, type TaxonomyOption } from "@/lib/etsy/options";
import { getT } from "@/lib/i18n/server";
import { INTL_TAGS, type Locale } from "@/lib/i18n/config";
import { WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { getCostDefaults, getFeeConfig, getListingDefaults, getMockupBadges } from "@/lib/settings";
import { BadgesCard } from "./badges-card";
import { SectionTabs, type SectionTabDef } from "@/components/section-tabs";
import { ConnectionCard } from "./connection-card";
import { DefaultsForm } from "./defaults-form";

import { PartnersCard } from "./partners-card";
import type { EtsyProductionPartner } from "@/lib/etsy/types";

import { FeeCard } from "./fee-card";
import { CostCard } from "./cost-card";
import { SyncStatusSection } from "@/components/sync/sync-status-list";
import { getSyncStatus } from "@/lib/sync-ops/status";

function formatDate(d: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d);
}

async function SettingsContent({ searchParams,session,recordId,legacy }: { searchParams: Promise<Record<string, string | string[] | undefined>>;session:AuthSession;recordId:string|null;legacy:boolean }) {
  const { t, locale } = await getT();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const connected = sp.connected === "1";

  const rows=legacy?undefined:await readManagedSettings(session,recordId!);
  const [status, defaults, feeConfig, costDefaults] = await Promise.all([selectedConnectionStatus(session,recordId), getListingDefaults(rows), getFeeConfig(rows), getCostDefaults(rows)]);
  const badges=session.legacyAccess?await getMockupBadges():null;
  const usable = status.connected;

  let loadError: string | null = null;
  let shippingProfiles: Option[] = [];
  let returnPolicies: Option[] = [];
  let readinessStates: Option[] = [];
  let productionPartners: Option[] = [];
  let partnerDetails: EtsyProductionPartner[] = [];
  let partnerError: string | null = null;
  let partnerLoaded = false;
  let taxonomy: TaxonomyOption[] = [];

  if (usable) {
    try {
      const api = recordId?await getShopApi(session,recordId):await getEtsy();
      // A partner read failure must not hide shipping, processing or taxonomy options.
      const [general, partners] = await Promise.allSettled([
        Promise.all([
          api.getShippingProfiles(),
          api.getReturnPolicies(),
          api.getReadinessStateDefinitions(),
          api.getSellerTaxonomyNodes(),
        ]),
        api.getProductionPartners(),
      ]);
      if (partners.status === "fulfilled") {
        partnerLoaded = true;
        partnerDetails = partners.value;
        productionPartners = partnerDetails.map((p) => ({ value: String(p.production_partner_id), label: p.partner_name }));
      } else {
        partnerError = partners.reason instanceof Error ? partners.reason.message : t("st.unknownError");
      }
      if (general.status === "rejected") throw general.reason;
      const [sp1, rp, rs, tx] = general.value;
      shippingProfiles = sp1.map((s) => ({ value: String(s.shipping_profile_id), label: s.title }));
      returnPolicies = rp.map((r) => ({
        value: String(r.return_policy_id),
        label: r.accepts_returns
          ? r.return_deadline
            ? t("st.returnAcceptsDays", { days: r.return_deadline })
            : t("st.returnAccepts")
          : t("st.returnRejects"),
      }));
      readinessStates = rs.map((r) => ({
        value: String(r.readiness_state_id),
        label: processingLabel(r, t),
      }));

      taxonomy = flattenTaxonomy(tx);
    } catch (err) {
      loadError = err instanceof WorkspaceShopError ? t(WORKSPACE_SHOP_ERROR_KEYS[err.code]) : err instanceof Error ? err.message : t("st.unknownError");
      if (!partnerLoaded && !partnerError) partnerError = loadError;
    }
  }

  const formProps = {
    initial: defaults,
    recordId,
    canApplyToDrafts:legacy,
    shippingProfiles,
    returnPolicies,
    readinessStates,
    productionPartners,
    taxonomy,
    whoMadeOptions: WHO_MADE.map((v) => ({ value: v, label: whoMadeLabelT(t, v) })),
    whenMadeOptions: WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabelT(t, v) })),
    connected: status.connected,
  };
  const syncStatus = legacy?await getSyncStatus():null;
  const tabs: SectionTabDef[] = [

    {
      id: "connection", anchors: ["baglanti"],
      label: t("st.tabs.connection"),
      badge: usable ? null : "!",
      badgeTone: "warn",
      content: (
        <ConnectionCard
          recordId={recordId}
          connected={status.connected}
          shopName={status.shopName}
          shopId={status.shopId}
          boundShopId={status.boundShopId}
          expiresAtLabel={status.expiresAt ? formatDate(status.expiresAt, locale) : null}
          flash={{ connected, error }}
        />
      ),
    },
    {
      id: "defaults", anchors: ["varsayilanlar"],
      label: t("st.tabs.defaults"),
      badge: loadError ? "!" : null,
      badgeTone: "error",
      content: <DefaultsForm {...formProps} scope="general" loadError={loadError} />,
    },
    {
      id: "partners",
      label: t("st.production.partnersTab"),
      badge: partnerError ? "!" : null,
      badgeTone: "error",
      content: <PartnersCard partners={partnerDetails} connected={status.connected} loadError={partnerError} />,
    },
    {
      id: "how-its-made",
      label: t("st.production.title"),
      content: <DefaultsForm {...formProps} scope="production" loadError={partnerError} />,
    },
    ...(badges?[{
      id: "mockup-badges", anchors: ["mockup-etiket"],
      label: t("badges.tab"),
      content: <BadgesCard initial={badges} />,
    }]:[]),
    { id: "fees", anchors: ["ucretler"], label: t("st.tabs.fees"), content: (
        <div className="space-y-5">
          <FeeCard initial={feeConfig} recordId={recordId} />
          <CostCard initial={costDefaults} recordId={recordId} />
        </div>
      ) },
    ...(syncStatus?[{id:"sync",anchors:["senkron"],label:t("st.tabs.sync"),content:<SyncStatusSection initial={syncStatus}/> }]:[]),
  ];
  return <SectionTabs tabs={tabs} defaultTab="connection" ariaLabel={t("st.tabsAria")} />;
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-44 w-full" />
      <Skeleton className="h-96 w-full" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

async function SettingsHeader() {
  const { t } = await getT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">{t("st.title")}</h1>
      <p className="text-muted-foreground">{t("st.subtitle")}</p></div>
      <Button variant="outline" nativeButton={false} render={<Link href="/shops?view=manage"/>}><Store/>{t("shops.manage")}</Button>
    </div>
  );
}

async function SettingsPageContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session=await requireAccountSession(),state=await currentShopState(session);
  const selected=state.shops.find(s=>s.id===state.view.selectedId&&!s.archivedAt);
  const sp=await searchParams;
  if(sp.tab==="drive"||sp.gconnected||sp.gerror)redirect("/account?drive=1#drive");
  const recordId=selected?.id??null;
  if(!selected&&!state.view.legacyBusiness)return <div className="mx-auto w-full max-w-[1800px] space-y-6"><SettingsHeader/><SettingsShopChooser shops={state.shops.filter(s=>!s.archivedAt).map(s=>({id:s.id,name:s.name??s.etsyShopId}))}/></div>;
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-12 w-64" />}>
        <SettingsHeader />
      </Suspense>
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent key={recordId??"bootstrap"} session={session} recordId={recordId} legacy={state.view.legacyBusiness} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function SettingsPage(props:{searchParams:Promise<Record<string,string|string[]|undefined>>}){return <Suspense fallback={<SettingsSkeleton/>}><SettingsPageContent {...props}/></Suspense>;}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/settings" {...props} owner={()=><SettingsPage {...props}/>}/>;
}
