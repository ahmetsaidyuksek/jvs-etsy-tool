import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionStatus, getEtsy } from "@/lib/etsy";
import { flattenTaxonomy, WHO_MADE_LABELS, whenMadeLabel, type Option, type TaxonomyOption } from "@/lib/etsy/options";
import { WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { isDriveConfigured } from "@/lib/drive/client";
import { getConnectionInfo } from "@/lib/drive/connection";
import { getFeeConfig, getListingDefaults, getMockupOptions } from "@/lib/settings";
import { SectionTabs, type SectionTabDef } from "@/components/section-tabs";
import { ConnectionCard } from "./connection-card";
import { DefaultsForm } from "./defaults-form";
import { DriveCard } from "./drive-card";
import { isPickerConfiguredOnServer } from "@/lib/drive/picker-config";

import { FeeCard } from "./fee-card";
import { MockupOptionsCard } from "./mockup-options-card";
import { ImportCard } from "./import-card";
import { SyncCard } from "./sync-card";

/** GOOGLE_REDIRECT_URI origin (Picker API anahtari kisiti ipucu). */
function googleRedirectOrigin(): string | null {
  try {
    return new URL(process.env.GOOGLE_REDIRECT_URI ?? "").origin;
  } catch {
    return null;
  }
}

function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d);
}

async function SettingsContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const connected = sp.connected === "1";
  const gerror = typeof sp.gerror === "string" ? sp.gerror : null;
  const gconnected = sp.gconnected === "1";

  const [status, defaults, feeConfig, drive, mockupOptions] = await Promise.all([
    getConnectionStatus(),
    getListingDefaults(),
    getFeeConfig(),
    getConnectionInfo(),
    getMockupOptions(),
  ]);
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
          ? `İade kabul edilir${r.return_deadline ? ` (${r.return_deadline} gün)` : ""}`
          : "İade kabul edilmez",
      }));
      readinessStates = rs.map((r) => ({
        value: String(r.readiness_state_id),
        label: `${r.readiness_state === "ready_to_ship" ? "Gönderime hazır" : "Siparişe göre"} · ${r.min_processing_time}-${r.max_processing_time} ${r.processing_time_unit === "weeks" ? "hafta" : "gün"}`,
      }));
      productionPartners = pp.map((p) => ({ value: String(p.production_partner_id), label: p.partner_name }));
      taxonomy = flattenTaxonomy(tx);
    } catch (err) {
      loadError = err instanceof Error ? err.message : "Bilinmeyen hata";
    }
  }

  const tabs: SectionTabDef[] = [
    {
      id: "baglanti",
      label: "Etsy Bağlantısı",
      badge: usable ? null : "!",
      badgeTone: "warn",
      content: (
        <ConnectionCard
          connected={status.connected}
          shopName={status.shopName}
          shopId={status.shopId}
          expiresAtLabel={status.expiresAt ? formatDate(status.expiresAt) : null}
          flash={{ connected, error }}
        />
      ),
    },
    {
      id: "varsayilanlar",
      label: "Varsayılan Listeleme Ayarları",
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
          whoMadeOptions={WHO_MADE.map((v) => ({ value: v, label: WHO_MADE_LABELS[v] }))}
          whenMadeOptions={WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabel(v) }))}
          loadError={loadError}
          connected={status.connected}
        />
      ),
    },
    { id: "ucretler", label: "Etsy Ücretleri", content: <FeeCard initial={feeConfig} /> },
    {
      id: "drive",
      label: "Google Drive",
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
        />
      ),
    },
    { id: "mockup", label: "Boş mockup seçenekleri", content: <MockupOptionsCard initial={mockupOptions} /> },
    {
      id: "senkron",
      label: "Senkron ve İçe Aktarma",
      content: (
        <>
          <ImportCard disabled={!usable} />
          <SyncCard etsyConnected={usable} driveConnected={drive !== null} />
        </>
      ),
    },
  ];
  // Baglanti donusu (?connected / ?error / ?gconnected / ?gerror) ilgili sekmede acilir.
  const defaultTab = gerror || gconnected ? "drive" : error || connected ? "baglanti" : undefined;

  return <SectionTabs tabs={tabs} defaultTab={defaultTab} ariaLabel="Ayar bölümleri" />;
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

export default function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Ayarlar</h1>
        <p className="text-muted-foreground">Etsy bağlantısı ve varsayılan listeleme ayarları.</p>
      </div>
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
