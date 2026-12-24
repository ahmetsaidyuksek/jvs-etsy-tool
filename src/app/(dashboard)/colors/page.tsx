import { connection } from "next/server";
import { Suspense } from "react";
import { SharedColors } from "@/components/colors-page";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getLibraryState, listColorProfiles } from "@/lib/mockup-library/service";
import { colorIdsInScope, getScope } from "@/lib/scope/service";
import { ScopeBar } from "@/components/scope-bar";

/** Ortak renk listesi: tum sistem (katalog modelleri, mockup sablonlari, profiller) bu listeyi kullanir. Renk yalnizca burada olusturulur. */
async function ColorsContent() {
  await connection();
  await requireOwnerWorkspaceSession();
  const [state, profiles, sc] = await Promise.all([getLibraryState(), listColorProfiles(), getScope()]);
  return <SharedColors initial={state} profiles={profiles} scopeColorIds={await colorIdsInScope(sc.modelIds)} scopeBar={<ScopeBar scope={sc.scope} tree={sc.tree} />} />;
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
