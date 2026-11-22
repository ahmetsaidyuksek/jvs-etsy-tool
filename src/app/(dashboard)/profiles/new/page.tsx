import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileForm } from "@/components/profiles/profile-form";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import { getFeeConfig, getListingDefaults, getMockupOptions } from "@/lib/settings";

async function NewProfileContent() {
  // Etsy secenekleri ve ucret ayarlari her istekte okunur.
  await connection();
  const [options, feeConfig, defaults, mockupOptions] = await Promise.all([loadEtsyOptions(), getFeeConfig(), getListingDefaults(), getMockupOptions()]);
  return <ProfileForm profile={null} options={options} feeConfig={feeConfig} defaults={defaults} mockupOptions={mockupOptions} />;
}

export default function NewProfilePage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Yeni Profil</h1>
        <p className="text-muted-foreground">
          <Link href="/profiles" className="hover:underline">
            Profillere dön
          </Link>
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <NewProfileContent />
      </Suspense>
    </div>
  );
}
