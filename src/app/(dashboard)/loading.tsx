"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n/client";
import { usePendingFeedback } from "@/lib/ux/pending";

/** Prefetchable route shell. The sidebar and header remain usable while a page streams. */
export default function Loading() {
  const t = useT();
  usePendingFeedback(true);
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5" aria-busy="true" aria-label={t("ux.loadingPage")}>
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2"><Skeleton className="h-7 w-40" /><Skeleton className="h-4 w-52 max-w-[50vw]" /></div>
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
      <Skeleton className="h-10 w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-32 rounded-xl" />)}
      </div>
    </div>
  );
}
