import { Suspense } from "react";
import { processingLabel } from "@/lib/etsy/processing";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionStatus, getEtsy } from "@/lib/etsy";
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
import { DriveCard } from "./drive-card";
import { isPickerConfiguredOnServer } from "@/lib/drive/picker-config";
import { FEATURE_DEFAULT_NAMES, FEATURE_FOLDER_KINDS, PER_CATEGORY_KINDS, getAllFeatureFolderSettings } from "@/lib/drive/feature-folders";

import { FeeCard } from "./fee-card";
import { CostCard } from "./cost-card";
import { SyncStatusSection } from "@/components/sync/sync-status-list";
import { getSyncStatus } from "@/lib/sync-ops/status";
import { StudioCard } from "./studio-card";
import { isGeminiConfigured } from "@/lib/studio/gemini";
import { configuredBgProviders } from "@/lib/studio/bg-providers";
import { getStudioSettings } from "@/lib/studio/service";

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

async function SettingsContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { t, locale } = await getT();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const connected = sp.connected === "1";
  const gerror = typeof sp.gerror === "string" ? sp.gerror : null;
  const gconnected = sp.gconnected === "1";

  const [status, defaults, feeConfig, drive, costDefaults, badges] = await Promise.all([getConnectionStatus(), getListingDefaults(), getFeeConfig(), getConnectionInfo(), getCostDefaults(), getMockupBadges()]);
  const featureSettings = await getAllFeatureFolderSettings();
  const studioSettings = await getStudioSettings();
  const featureFolders = FEATURE_FOLDER_KINDS.map((kind) => ({ kind, custom: featureSettings[kind], defaultName: FEATURE_DEFAULT_NAMES[kind], perCategory: PER_CATEGORY_KINDS.includes(kind) }));
  const usable = status.connected;

  let loadError: string | null = null;
  let shippingProfiles: Option[] = [];
  let returnPolicies: Option[] = [];
  let readinessStates: Option[] = [];
  let productionPartners: Option[] = [];
  let taxonomy: TaxonomyOption[] = [];

  if (usable) {
    try {
      const api = await getEtsy();
      const [sp1, rp, rs, pp, tx] = await Promise.all([
        api.getShippingProfiles(),
        api.getReturnPolicies(),
        api.getReadinessStateDefinitions(),
        api.getProductionPartners(),
        api.getSellerTaxonomyNodes(),
      ]);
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
      productionPartners = pp.map((p) => ({ value: String(p.production_partner_id), label: p.partner_name }));
      taxonomy = flattenTaxonomy(tx);
    } catch (err) {
      loadError = err instanceof Error ? err.message : t("st.unknownError");
    }
  }

  const syncStatus = await getSyncStatus();
  const tabs: SectionTabDef[] = [
    {
      id: "baglanti",
      label: t("st.tabs.connection"),
      badge: usable ? null : "!",
      badgeTone: "warn",
      content: (
        <ConnectionCard
          connected={status.connected}
          shopName={status.shopName}
          shopId={status.shopId}
          expiresAtLabel={status.expiresAt ? formatDate(status.expiresAt, locale) : null}
          flash={{ connected, error }}
        />
      ),
    },
    {
      id: "varsayilanlar",
      label: t("st.tabs.defaults"),
      badge: loadError ? "!" : null,
      badgeTone: "error",
      content: (
        <DefaultsForm
          initial={defaults}
          shippingProfiles={shippingProfiles}
          returnPolicies={returnPolicies}
          readinessStates={readinessStates}
          productionPartners={productionPartners}
          taxonomy={taxonomy}
          whoMadeOptions={WHO_MADE.map((v) => ({ value: v, label: whoMadeLabelT(t, v) }))}
          whenMadeOptions={WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabelT(t, v) }))}
          loadError={loadError}
          connected={status.connected}
        />
      ),
    },
    {
      id: "mockup-etiket",
      label: t("badges.tab"),
      content: <BadgesCard initial={badges} />,
    },
    { id: "ucretler", label: t("st.tabs.fees"), content: (
        <div className="space-y-5">
          <FeeCard initial={feeConfig} />
          <CostCard initial={costDefaults} />
        </div>
      ) },
    {
      id: "drive",
      label: t("st.tabs.drive"),
      badge: drive ? null : "!",
      badgeTone: "warn",
      content: (
        <DriveCard
          configured={isDriveConfigured()}
          email={drive?.email ?? null}
          connected={drive !== null}
          rootId={drive?.rootFolderId ?? null}
          rootName={drive?.rootFolderName ?? null}
          redirectOrigin={googleRedirectOrigin()}
          pickerConfigured={isPickerConfiguredOnServer()}
          flash={{ connected: gconnected, error: gerror }}
          featureFolders={featureFolders}
        />
      ),
    },
    { id: "yapay-zeka", label: t("studio.settings.tab"), badge: isGeminiConfigured() ? null : "!", badgeTone: "warn", content: <StudioCard initial={studioSettings} geminiOn={isGeminiConfigured()} providers={configuredBgProviders()} /> },
    {
      id: "senkron",
      label: t("st.tabs.sync"),
      content: (
        <SyncStatusSection initial={syncStatus} />
      ),
    },
  ];
  // Baglanti donusu (?connected / ?error / ?gconnected / ?gerror) ilgili sekmede acilir.
  const defaultTab = gerror || gconnected ? "drive" : error || connected ? "baglanti" : undefined;

  return <SectionTabs tabs={tabs} defaultTab={defaultTab} ariaLabel={t("st.tabsAria")} />;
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
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("st.title")}</h1>
      <p className="text-muted-foreground">{t("st.subtitle")}</p>
    </div>
  );
}

export default function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-12 w-64" />}>
        <SettingsHeader />
      </Suspense>
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
