import { Suspense } from "react";
import { connection } from "next/server";
import { MockupFlow } from "@/components/mockup/mockup-flow";
import { SyncButton } from "@/components/sync/sync-button";
import { Skeleton } from "@/components/ui/skeleton";
import { getT } from "@/lib/i18n/server";
import { loadMockupFlowData } from "@/lib/mockup/flow-data";
import { parseSkuIdsParam } from "@/lib/mockup/preselect";

type SearchParams = Record<string, string | string[] | undefined>;

async function MockupContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  const sp = await searchParams;
  const sectionParam = typeof sp.section === "string" ? sp.section : undefined;
  const data = await loadMockupFlowData(sectionParam, parseSkuIdsParam(sp.skus));

  return (
    <MockupFlow
      key={`${data.selectedSectionId ?? "-"}:${data.preselectedSkuIds.join(",")}`}
      preselectedSkuIds={data.preselectedSkuIds}
      sections={data.sections}
      selectedSectionId={data.selectedSectionId}
      skus={data.skus}
      profiles={data.profiles}
      profileUsage={data.profileUsage}
      googleConnected={data.googleConnected}
    />
  );
}

async function MockupHeader() {
  const { t } = await getT();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("mockupPage.title")}</h1>
        <p className="text-muted-foreground">{t("mockupPage.subtitle")}</p>
      </div>
      <SyncButton kind="generated-mockups" label={t("mockupPage.syncLabel")} />
    </div>
  );
}

export default function MockupPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <MockupHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <MockupContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
