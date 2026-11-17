"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Tablo yalnizca tarayicida calisir (olcum, localStorage, pano erisimi); sunucuda render edilmez.
export const BulkGridLoader = dynamic(() => import("./bulk-grid").then((m) => m.BulkGrid), {
  ssr: false,
  loading: () => (
    <div className="space-y-3">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-[480px] w-full" />
    </div>
  ),
});
