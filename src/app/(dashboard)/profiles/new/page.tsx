import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileForm } from "@/components/profiles/profile-form";
import { ProfileTranslationsEditor } from "@/components/translations/profile-translations-editor";
import { TRANSLATION_TARGETS, isEtsySupportedLanguage } from "@/lib/translations/languages";
import { getBusinessScope } from "@/lib/business-scope";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import { getFeeConfig, getListingDefaults } from "@/lib/settings";
import { listCatalogStyles } from "@/lib/brand-catalog/tree";
import { getScope } from "@/lib/scope/service";

async function scopedCatalogStyles() {
  const [all, sc] = await Promise.all([listCatalogStyles(), getScope()]);
  return sc.modelIds ? all.filter((m) => sc.modelIds!.includes(m.key)) : all;
}

async function NewProfileContent() {
  await requireOwnerWorkspaceSession();
  // Etsy secenekleri ve ucret ayarlari her istekte okunur.
  await connection();
  const { shop } = await getBusinessScope();
  const [options, feeConfig, defaults] = await Promise.all([shop ? loadEtsyOptions() : { shippingProfiles: [], returnPolicies: [], productionPartners: [], readinessStates: [], taxonomy: [], error: null }, getFeeConfig(shop ? undefined : []), getListingDefaults(shop ? undefined : [])]);
  const languages = TRANSLATION_TARGETS.map((language) => ({ language, supported: isEtsySupportedLanguage(language), template: null }));
  return (
    <ProfileForm
      // Yeni profil: secili tur/marka kapsamindaki modeller
      catalogModels={await scopedCatalogStyles()}
      profile={null}
      options={options}
      feeConfig={feeConfig}
      defaults={defaults}
      translations={<ProfileTranslationsEditor profileId={null} languages={languages} sample={{ colors: [], sizes: [], priceCents: 0 }} />}
    />
  );
}

export default function NewProfilePage() {
  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <NewProfileContent />
      </Suspense>
    </div>
  );
}
