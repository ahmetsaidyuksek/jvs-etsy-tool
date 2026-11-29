import { connection } from "next/server";
import { Suspense } from "react";
import { SharedColors } from "@/components/catalog/shared-colors";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getLibraryState, listColorProfiles } from "@/lib/mockup-library/service";

/** Ortak renk listesi: tum sistem (katalog modelleri, mockup sablonlari, profiller) bu listeyi kullanir. Renk yalnizca burada olusturulur. */
async function ColorsContent() {
  await connection();
  await requireSession();
  const [state, profiles] = await Promise.all([getLibraryState(), listColorProfiles()]);
  return <SharedColors initial={state} profiles={profiles} />;
}

export default function SharedColorsPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <ColorsContent />
      </Suspense>
    </div>
  );
}
