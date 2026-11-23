import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LinkedListings } from "@/components/profiles/linked-listings";
import { ProfileForm } from "@/components/profiles/profile-form";
import { requireSession } from "@/lib/auth";
import { getConnectionInfo } from "@/lib/drive";
import { getProfileMediaState } from "@/lib/profile-media/service";
import { getLibraryState, getProfileLinks } from "@/lib/mockup-library/service";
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
  return (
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
      linkedListings={<LinkedListings items={linked} />}
    />
  );
}

export default async function EditProfilePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const profile = await getProfile(id);
  if (!profile) notFound();

  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EditProfileContent profile={profile} />
      </Suspense>
    </div>
  );
}
