import { selectedShop, readSectionSnapshot } from "@/lib/sections/remote";
import Link from "@/components/ui/navigation-link";
import { parseProfileModels } from "@/lib/brand-catalog/multi-profile";
import { getCatalogStyle } from "@/lib/brand-catalog/tree";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExternalLink, Lock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ListingCopyButton } from "@/components/listings/listing-copy-button";
import { ListingLocks } from "@/components/listings/listing-locks";
import { ListingForm } from "@/components/listings/listing-form";
import { formValuesFromListing } from "@/components/listings/form-values";
import { AdsSwitch } from "@/components/listings/ads-switch";
import { CopyIdButton } from "@/components/listings/copy-id-button";
import { MissingBadge, StateBadge, SyncBadge } from "@/components/listings/status-badges";
import { buildDefaultHints, loadEtsyOptions } from "@/lib/etsy/load-options";
import type { ListingDTO } from "@/lib/listing-types";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getListing } from "@/lib/repositories/listings";
import type { SectionTabDef } from "@/components/section-tabs";
import { ListingReadinessCard } from "@/components/readiness/readiness-card";
import { computeReadiness } from "@/lib/readiness/load";
import { getListingDefaults } from "@/lib/settings";
import { getT } from "@/lib/i18n/server";
import { INTL_TAGS, type Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/default-t";
import { SeoPanel } from "@/components/seo/seo-panel";
import { ListingTranslationsPanel, type LanguageState } from "@/components/translations/listing-translations-panel";
import { computeSeo } from "@/lib/seo/load";
import { TRANSLATION_TARGETS, isEtsySupportedLanguage } from "@/lib/translations/languages";
import { generateFromProfile, getListingTranslations } from "@/lib/translations/service";

// Duzenleme sayfasi blocking olarak isaretlenir (prerender sirasinda calisir hale gelmesi icin).
export const instant = false;

function formatDate(d: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(d);
}

function AdsPanel({ listing, t }: { listing: ListingDTO; t: TFunction }) {
  return (
    <Card>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <AdsSwitch id={listing.id} initial={listing.adsEnabled} size="default" />
            {t("lf.ads.track")}
          </label>
          <a
            href="https://www.etsy.com/your/shops/me/advertising"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            {t("lf.ads.open")} <ExternalLink className="size-3.5" />
          </a>
          {listing.etsyListingId && (
            <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
              {t("lf.ads.etsyId")} <span className="font-mono">{listing.etsyListingId}</span>
              <CopyIdButton value={listing.etsyListingId} />
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("lf.ads.note")}</p>
      </CardContent>
    </Card>
  );
}

function SyncInfo({ listing, t, locale }: { listing: ListingDTO; t: TFunction; locale: Locale }) {
  return (
    <>
      {listing.origin === "imported" && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
          data-testid="imported-banner"
        >
          <Lock className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="font-medium">{t("lf.sync.importedTitle")}</p>
            <p className="mt-0.5 text-muted-foreground">{t("lf.sync.importedBody")}</p>
          </div>
        </div>
      )}
      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <StateBadge state={listing.state} />
            <SyncBadge status={listing.syncStatus} error={listing.syncError} />
            <MissingBadge at={listing.etsyMissingAt} />
            {listing.etsyListingId ? (
              <a
                href={`https://www.etsy.com/listing/${listing.etsyListingId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
              >
                Etsy #{listing.etsyListingId} <ExternalLink className="size-3.5" />
              </a>
            ) : (
              <span className="text-sm text-muted-foreground">{t("lf.sync.notPushed")}</span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {t("lf.sync.lastSync", { date: listing.lastSyncedAt ? formatDate(listing.lastSyncedAt, locale) : "—" })}
          </p>
        </CardContent>
      </Card>

      {listing.syncStatus === "error" && listing.syncError && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-medium">{t("lf.sync.failedTitle")}</p>
          <p className="mt-1 break-words">{listing.syncError}</p>
        </div>
      )}
    </>
  );
}

async function EditListingContent({ listing }: { listing: ListingDTO }) {
  const { t, locale } = await getT();
  const { workspaceId, shop } = await selectedShop();
  const [defaults, options, profile, skuRow, sectionRow, readiness, remote] = await Promise.all([
    getListingDefaults(),
    loadEtsyOptions(),
    listing.profileId ? prisma.listingProfile.findUnique({ where: { id: listing.profileId }, select: { name: true, catalogStyle: true, catalogModels: true } }) : null,
    listing.skuId ? prisma.sku.findUnique({ where: { id: listing.skuId }, select: { code: true, _count: { select: { designs: true } } } }) : null,
    listing.sectionId ? prisma.section.findUnique({ where: { id: listing.sectionId }, select: { name: true, etsySectionId: true } }) : null,
    computeReadiness([listing], t),
    readSectionSnapshot(workspaceId, shop.id),
  ]);
  const readinessResult = readiness.get(listing.id);
  const catalogModel = await getCatalogStyle(profile?.catalogStyle);
  const imported = listing.origin === "imported";
  const [seoMap, stored, generated] = await Promise.all([
    computeSeo([listing]),
    imported ? [] : getListingTranslations(listing.id),
    imported ? [] : generateFromProfile(listing),
  ]);
  const seo = seoMap.get(listing.id);
  const extraTabs: SectionTabDef[] = [];
  if (readinessResult?.applicable) {
    const errorCount = readinessResult.items.filter((i) => i.level === "error").length;
    const warnCount = readinessResult.items.filter((i) => i.level === "warn").length;
    extraTabs.push({
      id: "hazirlik",
      label: t("lf.tabs.readiness"),
      badge: errorCount > 0 ? t("lf.tabs.issues", { count: errorCount }) : warnCount > 0 ? t("lf.tabs.warnings", { count: warnCount }) : t("lf.tabs.ready"),
      badgeTone: errorCount > 0 ? "error" : warnCount > 0 ? "warn" : "success",
      content: <ListingReadinessCard result={readinessResult} />,
    });
  }
  if (seo) {
    extraTabs.push({
      id: "seo",
      label: "SEO",
      badge: seo.score,
      badgeTone: seo.band === "poor" ? "error" : seo.band === "ok" ? "warn" : "success",
      content: <SeoPanel result={seo} imported={imported} />,
    });
  }
  if (!imported) {
    const languages: LanguageState[] = TRANSLATION_TARGETS.map((language) => {
      const st = stored.find((x) => x.language === language);
      const gen = generated.find((x) => x.language === language);
      return {
        language,
        supported: isEtsySupportedLanguage(language),
        stored: st ? { title: st.title, description: st.description, tags: st.tags, source: st.source, etsySyncedAt: st.etsySyncedAt ? st.etsySyncedAt.toISOString() : null } : null,
        generated: gen ? { title: gen.title, description: gen.description, tags: gen.tags, titleFromMain: gen.titleFromMain } : null,
      };
    });
    extraTabs.push({
      id: "ceviriler",
      label: t("trans.title"),
      badge: stored.length > 0 ? stored.length : undefined,
      content: <ListingTranslationsPanel listingId={listing.id} hasProfile={listing.profileId != null} languages={languages} />,
    });
  }
  extraTabs.push({ id: "reklam", label: t("lf.tabs.ads"), content: <AdsPanel listing={listing} t={t} /> });
  if (listing.origin !== "imported" && listing.lockedGroups.length > 0) {
    extraTabs.push({
      id: "kilitler",
      label: t("lf.tabs.locks"),
      badge: listing.lockedGroups.length,
      content: <ListingLocks listingId={listing.id} locks={listing.lockedGroups} profileName={profile?.name ?? null} />,
    });
  }
  return (
    <div className="space-y-6">
      <SyncInfo listing={listing} t={t} locale={locale} />
      <ListingForm
        etsySections={remote?.sections ?? []}
        folderDefault={sectionRow?.etsySectionId ?? null}
        etsySectionOverride={listing.etsySectionOverride ?? null}
        extraTabs={extraTabs}
        readOnly={listing.origin === "imported"}
        willDetachFromProfile={listing.profileId != null && !listing.lockedGroups.includes("pricing")}
        listingId={listing.id}
        currencyCode={listing.currencyCode}
        initial={formValuesFromListing(listing)}
        options={options}
        hints={buildDefaultHints(defaults, options)}
        templateInfo={{ skuCode: skuRow?.code ?? listing.sku, sectionName: sectionRow?.name ?? null, designCount: skuRow?._count.designs ?? null, catalogStyle: catalogModel, catalogModels: parseProfileModels(profile?.catalogModels) }}
      />
    </div>
  );
}

function EditListingSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  // Oturum cerezi istek aninda okunur; sayfa statik kabuk olarak sunulmaz ve kayit yoksa
  // notFound() akis baslamadan calisir (404 durumu).
  await requireSession();
  const { t } = await getT();
  const { id } = await params;
  const listing = await getListing(id);
  if (!listing) notFound();

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("lf.page.title")}</h1>
          <p className="text-muted-foreground">
            <Link href="/listings" className="hover:underline">
              {t("lf.page.back")}
            </Link>
          </p>
        </div>
        <ListingCopyButton listingId={listing.id} title={listing.title} />
      </div>
      <Suspense fallback={<EditListingSkeleton />}>
        <EditListingContent listing={listing} />
      </Suspense>
    </div>
  );
}
