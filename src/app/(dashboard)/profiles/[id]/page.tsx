import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileForm } from "@/components/profiles/profile-form";
import { requireSession } from "@/lib/auth";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import type { ProfileDTO } from "@/lib/profiles/types";
import { getProfile } from "@/lib/repositories/profiles";
import { getFeeConfig } from "@/lib/settings";

// Duzenleme sayfasi blocking olarak isaretlenir (listings/[id] ile ayni desen).
export const instant = false;

async function EditProfileContent({ profile }: { profile: ProfileDTO }) {
  const [options, feeConfig] = await Promise.all([loadEtsyOptions(), getFeeConfig()]);
  return <ProfileForm key={profile.updatedAt.getTime()} profile={profile} options={options} feeConfig={feeConfig} />;
}

export default async function EditProfilePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const profile = await getProfile(id);
  if (!profile) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Profili Düzenle</h1>
        <p className="text-muted-foreground">
          {profile.name} ·{" "}
          <Link href="/profiles" className="hover:underline">
            Profillere dön
          </Link>
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EditProfileContent profile={profile} />
      </Suspense>
    </div>
  );
}
