import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileForm } from "@/components/profiles/profile-form";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import { getFeeConfig, getListingDefaults } from "@/lib/settings";

async function NewProfileContent() {
  // Etsy secenekleri ve ucret ayarlari her istekte okunur.
  await connection();
  const [options, feeConfig, defaults] = await Promise.all([loadEtsyOptions(), getFeeConfig(), getListingDefaults()]);
  return <ProfileForm profile={null} options={options} feeConfig={feeConfig} defaults={defaults} />;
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
