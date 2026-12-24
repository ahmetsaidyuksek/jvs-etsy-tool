import { ShopConfig } from "@/components/profiles/shop-config";
import { prisma, sharedPrisma } from "@/lib/db";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LinkedListings } from "@/components/profiles/linked-listings";
import { ProfileForm } from "@/components/profiles/profile-form";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getConnectionInfo } from "@/lib/drive";
import { getProfileMediaState } from "@/lib/profile-media/service";
import { getLibraryState, getProfileLinks } from "@/lib/mockup-library/service";
import { getBusinessScope } from "@/lib/business-scope";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import type { ProfileDTO } from "@/lib/profiles/types";
import { listLinkedListings } from "@/lib/profiles/propagate-service";
import { getProfile } from "@/lib/repositories/profiles";
import { getFeeConfig, getListingDefaults } from "@/lib/settings";
import { getCatalogStyle, listCatalogStyles } from "@/lib/brand-catalog/tree";
import { listStyleColors, profileModelEntries, profileModelMedia } from "@/lib/brand-catalog/service";
import { getConnectionStatus } from "@/lib/etsy";
import { modelOfferedSizes } from "@/lib/brand-catalog/sizes";
import type { ProfileChartModel } from "@/components/profiles/profile-chart";
import { ProfileModelsSync, type ProfileModelInfo } from "@/components/catalog/profile-models-sync";
import { ProfileTranslationsEditor, type ProfileLanguage } from "@/components/translations/profile-translations-editor";
import { TRANSLATION_TARGETS, isEtsySupportedLanguage } from "@/lib/translations/languages";
import { getProfileTemplates } from "@/lib/translations/service";

// Duzenleme sayfasi blocking olarak isaretlenir (listings/[id] ile ayni desen).
export const instant = false;

async function EditProfileContent({ profile }: { profile: ProfileDTO }) {
  const { shop } = await getBusinessScope();
  const home = await prisma.listingProfile.findUniqueOrThrow({ where: { id: profile.id }, select: { homeShopId: true } });
  const linkedTemplate = shop && home.homeShopId !== shop.id;
  if (linkedTemplate) {
    const options = await loadEtsyOptions();
    return <>
      <h1 className="mb-4 text-xl font-semibold">{profile.name}</h1>
      <ShopConfig profile={profile} options={options} />
    </>;
  }
  const [options, feeConfig, defaults, media, drive, linked, library, mockupLinks, templates] = await Promise.all([
    shop ? loadEtsyOptions() : { shippingProfiles: [], returnPolicies: [], productionPartners: [], readinessStates: [], taxonomy: [], error: null },
    getFeeConfig(shop ? undefined : []),
    getListingDefaults(shop ? undefined : []),
    getProfileMediaState(profile.id),
    getConnectionInfo(),
    shop ? listLinkedListings(profile.id) : [],
    getLibraryState(),
    getProfileLinks(profile.id),
    getProfileTemplates(profile.id),
  ]);
  const languages: ProfileLanguage[] = TRANSLATION_TARGETS.map((language) => {
    const tpl = templates.find((x) => x.language === language);
    return { language, supported: isEtsySupportedLanguage(language), template: tpl ? { title: tpl.title, description: tpl.description, tags: tpl.tags } : null };
  });
  const entries = await profileModelEntries(profile.id);
  const modelInfos: ProfileModelInfo[] = (await Promise.all(entries.map(async (e) => ({ e, s: await getCatalogStyle(e.id) }))))
    .filter((x) => x.s)
    .map(({ e, s }) => ({ id: e.id, label: entries.length > 1 ? e.label : "", title: [s!.brand, s!.style, s!.name].filter(Boolean).join(" ") }));
  // Chart olusturucu: YALNIZCA profilin kendi degerleri. Bedenler profilin Size degerlerinden (birlesik duzende
  // "Etiket / S" -> modelin bedeni), renkler profilin Color degerlerinden; profilde olmayan beden/renk gelmez.
  const picked = new Set(profile.colors.map((c) => c.value.trim().toLowerCase()));
  const offered = profile.sizes.map((x) => x.value);
  const chartModels: ProfileChartModel[] = (
    await Promise.all(
      entries.map(async (e) => {
        const style = await getCatalogStyle(e.id);
        if (!style) return null;
        const all = await listStyleColors(e.id);
        const mine = all.filter((c) => picked.has(c.name.trim().toLowerCase()));
        const sizes = modelOfferedSizes(style.sizes, e.label, offered) ?? [];
        const sizeChart = Object.fromEntries(Object.entries(style.sizeChart).filter(([k]) => sizes.includes(k)));
        const title = [style.brand, style.style, style.name].filter(Boolean).join(" ");
        return { key: e.id, label: e.label ? `${e.label} — ${title}` : title, style: { ...style, sizes, sizeChart }, colors: mine };
      }),
    )
  ).filter((x): x is ProfileChartModel => x !== null);
  const etsy = await getConnectionStatus();
  return (
    <>
    {modelInfos.length > 0 && <ProfileModelsSync profileId={profile.id} models={modelInfos} />}
    <ShopConfig profile={profile} options={options} />
    <ProfileForm
      catalogModels={await listCatalogStyles()}
      key={profile.updatedAt.getTime()}
      profile={profile}
      options={options}
      feeConfig={feeConfig}
      defaults={defaults}
      media={media}
      driveConnected={drive !== null}
      modelMedia={modelInfos.length > 0 ? await profileModelMedia(profile.id) : []}
      chartModels={chartModels}
      storeName={etsy.shopName ?? ""}
      linkedCount={linked.length}
      library={library}
      mockupLinks={mockupLinks}
      linkedListings={<LinkedListings items={linked} />}
      translations={
        <ProfileTranslationsEditor
          profileId={profile.id}
          languages={languages}
          sample={{ colors: profile.colors.map((c) => c.value), sizes: profile.sizes.map((s) => s.value), priceCents: profile.price }}
        />
      }
    />
    </>
  );
}

export default async function EditProfilePage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerWorkspaceSession();
  const { id } = await params;
  const { shop } = await getBusinessScope();
  const owner = await sharedPrisma.listingProfile.findUnique({ where: { id }, select: { homeShopId: true } });
  if (!owner) notFound();
  const profile = await getProfile(id, shop && owner.homeShopId !== shop.id ? prisma : sharedPrisma);
  if (!profile) notFound();

  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EditProfileContent profile={profile} />
      </Suspense>
    </div>
  );
}
