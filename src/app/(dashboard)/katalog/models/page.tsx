import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth";
import { listModelIndex, listModelIndexCategories } from "@/lib/brand-catalog/model-index-query";
import { AllModels } from "@/components/catalog/all-models";
import { Skeleton } from "@/components/ui/skeleton";

type Params = Promise<{ cat?: string | string[]; sub?: string | string[] }>;
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireSession();
  const params = await searchParams;
  const [rows, categories] = await Promise.all([listModelIndex(), listModelIndexCategories()]);
  const cat = typeof params.cat === "string" ? params.cat : "";
  const category = categories.find((c) => c.id === cat);
  const sub = typeof params.sub === "string" ? params.sub : "";
  const selected = sub === "unassigned" || category?.subcategories.some((s) => s.id === sub) ? sub : "";
  return <AllModels key={cat + ":" + selected} rows={rows} categoryFacets={categories} initialCategory={category?.id ?? ""} initialSubcategory={selected} />;
}

export default function ModelsPage({ searchParams }: { searchParams: Params }) {
  return <div className="mx-auto w-full max-w-[1600px]">
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  </div>;
}
