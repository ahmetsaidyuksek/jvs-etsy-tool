import { Suspense } from "react";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { LocalListingsCard } from "@/components/dashboard/local-listings-card";
import { SalesSummaryCard } from "@/components/dashboard/sales-summary-card";
import { ShopStats } from "@/components/dashboard/shop-stats";
import {
  DashboardHeaderSkeleton,
  LocalListingsSkeleton,
  ShopStatsSkeleton,
} from "@/components/dashboard/skeletons";

type SearchParams = Record<string, string | string[] | undefined>;

export default function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<DashboardHeaderSkeleton />}>
        <DashboardHeader searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<ShopStatsSkeleton />}>
        <ShopStats searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<LocalListingsSkeleton />}>
        <SalesSummaryCard />
      </Suspense>
      <Suspense fallback={<LocalListingsSkeleton />}>
        <LocalListingsCard />
      </Suspense>
    </div>
  );
}
