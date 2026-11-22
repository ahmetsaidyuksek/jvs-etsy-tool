import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileCopyButton } from "@/components/profiles/profile-copy-button";
import { LinkedListings } from "@/components/profiles/linked-listings";
import { ProfileForm } from "@/components/profiles/profile-form";
import { requireSession } from "@/lib/auth";
import { getConnectionInfo } from "@/lib/drive";
import { getProfileMediaState } from "@/lib/profile-media/service";
import { getLibraryState, getProfileLinks } from "@/lib/mockup-library/service";
import type { SectionTabDef } from "@/components/section-tabs";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import type { ProfileDTO } from "@/lib/profiles/types";
import { listLinkedListings } from "@/lib/profiles/propagate-service";
import { getProfile } from "@/lib/repositories/profiles";
import { getFeeConfig, getListingDefaults } from "@/lib/settings";

// Duzenleme sayfasi blocking olarak isaretlenir (listings/[id] ile ayni desen).
export const instant = false;

async function EditProfileContent({ profile }: { profile: ProfileDTO }) {
  const [options, feeConfig, defaults, media, drive, linked, library, mockupLinks] = await Promise.all([
    loadEtsyOptions(),
    getFeeConfig(),
    getListingDefaults(),
    getProfileMediaState(profile.id),
    getConnectionInfo(),
    listLinkedListings(profile.id),
    getLibraryState(),
    getProfileLinks(profile.id),
  ]);
  const extraTabs: SectionTabDef[] = [{ id: "bagli-ilanlar", label: "Bağlı ilanlar", badge: linked.length, content: <LinkedListings items={linked} /> }];
  return (
    <div className="space-y-6">
      <ProfileForm
        key={profile.updatedAt.getTime()}
        profile={profile}
        options={options}
        feeConfig={feeConfig}
        defaults={defaults}
        media={media}
        driveConnected={drive !== null}
        linkedCount={linked.length}
        library={library}
        mockupLinks={mockupLinks}
        extraTabs={extraTabs}
      />
    </div>
  );
}

export default async function EditProfilePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const profile = await getProfile(id);
  if (!profile) notFound();

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Profili Düzenle</h1>
          <p className="text-muted-foreground">
            {profile.name} ·{" "}
            <Link href="/profiles" className="hover:underline">
              Profillere dön
            </Link>
          </p>
        </div>
        <ProfileCopyButton profileId={profile.id} profileName={profile.name} />
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EditProfileContent profile={profile} />
      </Suspense>
    </div>
  );
}
