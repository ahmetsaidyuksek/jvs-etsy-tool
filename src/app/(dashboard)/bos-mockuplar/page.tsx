import { connection } from "next/server";
import { Suspense } from "react";
import { LibraryClient } from "@/components/mockup-library/library-client";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";
import { getLibraryState, listCatalogModelOptions, listSectionNames } from "@/lib/mockup-library/service";
import { getMockupOptions } from "@/lib/settings";
import { getScope } from "@/lib/scope/service";
import { ScopeBar } from "@/components/scope-bar";

async function LibraryContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [state, options, drive, allModels, sectionNames, sc] = await Promise.all([getLibraryState(), getMockupOptions(), getConnectionInfo(), listCatalogModelOptions(), listSectionNames(), getScope()]);
  // Tur/marka kapsami: formdaki modeller ve listelenen mockup'lar kapsamdakiler
  const models = sc.modelIds ? allModels.filter((m) => sc.modelIds!.includes(m.id)) : allModels;
  const color = (await searchParams).color;
  return (
    <div className="space-y-4">
      <ScopeBar scope={sc.scope} tree={sc.tree} />
      <LibraryClient scopeModelIds={sc.modelIds} initial={state} options={{ ...options, models, sectionNames }} driveConnected={drive !== null} initialColor={typeof color === "string" ? color : ""} />
    </div>
  );
}

async function LibraryHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("mlib.title")}</h1>
      <p className="text-muted-foreground">{t("mlib.subtitle")}</p>
    </div>
  );
}

export default function MockupLibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <LibraryHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <LibraryContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
