import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth";
import { listModelIndex } from "@/lib/brand-catalog/model-index-query";
import { AllModels } from "@/components/catalog/all-models";
import { Skeleton } from "@/components/ui/skeleton";

type Params = Promise<{ cat?: string | string[] }>;
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireSession();
  const params = await searchParams;
  const rows = await listModelIndex();
  const cat = typeof params.cat === "string" ? params.cat : "";
  return <AllModels key={cat} rows={rows} initialCategory={rows.some((m) => m.categoryId === cat) ? cat : ""} />;
}

export default function ModelsPage({ searchParams }: { searchParams: Params }) {
  return <div className="mx-auto w-full max-w-[1600px]">
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  </div>;
}
