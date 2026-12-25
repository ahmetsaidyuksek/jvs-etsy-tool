import { driveWorkspace } from "@/lib/i18n/dictionaries/drive-workspace";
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
import { isDriveConfigured } from "@/lib/drive/client";
import { getConnectionInfo } from "@/lib/drive/connection";
import { getCostDefaults, getFeeConfig, getListingDefaults, getMockupBadges } from "@/lib/settings";
import { BadgesCard } from "./badges-card";
import { SectionTabs, type SectionTabDef } from "@/components/section-tabs";
import { ConnectionCard } from "./connection-card";
import { DefaultsForm } from "./defaults-form";

import { PartnersCard } from "./partners-card";
import type { EtsyProductionPartner } from "@/lib/etsy/types";
import { DriveCard } from "./drive-card";
import { isPickerConfiguredOnServer } from "@/lib/drive/picker-config";
import { FEATURE_DEFAULT_NAMES, FEATURE_FOLDER_KINDS, PER_CATEGORY_KINDS, getAllFeatureFolderSettings } from "@/lib/drive/feature-folders";

import { FeeCard } from "./fee-card";
import { CostCard } from "./cost-card";
import { SyncStatusSection } from "@/components/sync/sync-status-list";
import { getSyncStatus } from "@/lib/sync-ops/status";

/** GOOGLE_REDIRECT_URI origin (Picker API anahtari kisiti ipucu). */
function googleRedirectOrigin(): string | null {
  try {
    return new URL(process.env.GOOGLE_REDIRECT_URI ?? "").origin;
  } catch {
    return null;
  }
}

function formatDate(d: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d);
}

async function SettingsContent({ searchParams,session,recordId,legacy }: { searchParams: Promise<Record<string, string | string[] | undefined>>;session:AuthSession;recordId:string|null;legacy:boolean }) {
  const { t, locale } = await getT();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const connected = sp.connected === "1";
  const gerror = typeof sp.gerror === "string" ? sp.gerror : null;
  const gconnected = sp.gconnected === "1";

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
    {id:"drive",label:t("st.tabs.drive"),content:<SharedDriveSettings connected={gconnected} error={gerror}/>},
    ...(syncStatus?[{id:"sync",anchors:["senkron"],label:t("st.tabs.sync"),content:<SyncStatusSection initial={syncStatus}/> }]:[]),
  ];
  // Baglanti donusu (?connected / ?error / ?gconnected / ?gerror) ilgili sekmede acilir.
  const defaultTab = sp.tab === "drive" || gerror || gconnected ? "drive" : "connection";

  return <SectionTabs tabs={tabs} defaultTab={defaultTab} ariaLabel={t("st.tabsAria")} />;
}

async function SharedDriveSettings({connected,error}:{connected:boolean;error:string|null}){
  const [drive,featureSettings]=await Promise.all([getConnectionInfo(),getAllFeatureFolderSettings()]);
  const featureFolders=FEATURE_FOLDER_KINDS.map(kind=>({kind,custom:featureSettings[kind],defaultName:FEATURE_DEFAULT_NAMES[kind],perCategory:PER_CATEGORY_KINDS.includes(kind)}));
  const d = driveWorkspace[(await getT()).locale];
  return <div className="space-y-3">
    {!drive && <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{d.warning}</p>}
    <p className="text-sm text-muted-foreground">{d.layout}</p>
    <DriveCard configured={isDriveConfigured()} email={drive?.email??null} connected={drive!==null} rootId={drive?.rootFolderId??null} rootName={drive?.rootFolderName??null} redirectOrigin={googleRedirectOrigin()} pickerConfigured={isPickerConfiguredOnServer()} flash={{connected,error}} featureFolders={featureFolders}/>
  </div>;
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
  const recordId=selected?.id??null;
  if(!selected&&!state.view.legacyBusiness)return <div className="mx-auto w-full max-w-[1800px] space-y-6"><SettingsHeader/><SettingsShopChooser shops={state.shops.filter(s=>!s.archivedAt).map(s=>({id:s.id,name:s.name??s.etsyShopId}))}/>{<SharedDriveSettings connected={sp.gconnected==="1"} error={typeof sp.gerror==="string"?sp.gerror:null}/>}</div>;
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
