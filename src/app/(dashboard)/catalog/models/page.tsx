import { Suspense } from "react";
import { connection } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { listModelIndex, listModelIndexCategories } from "@/lib/brand-catalog/model-index-query";
import { CatalogTabs } from "@/components/catalog/catalog-tabs";
import { AllModels } from "@/components/catalog/all-models";
import { Skeleton } from "@/components/ui/skeleton";

type Params = Promise<{ cat?: string | string[]; sub?: string | string[]; node?: string | string[] }>;
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireOwnerWorkspaceSession();
  const params = await searchParams;
  const [rows, categories] = await Promise.all([listModelIndex(), listModelIndexCategories()]);
  const cat = typeof params.cat === "string" ? params.cat : "";
  const category = categories.find((c) => c.id === cat);
  const node = typeof params.node === "string" ? Number(params.node) : null;
  const sub = typeof params.sub === "string" ? params.sub : category?.subcategories.find(s => node !== null && s.taxonomyId === node)?.id ?? "";
  const selected = sub === "unassigned" || category?.subcategories.some((s) => s.id === sub) ? sub : "";
  const pathById = new Map(categories.flatMap(c=>c.subcategories.map(s=>[s.id,s.name] as const)));
  const withPaths = rows.map(m=>({...m,subcategory:m.subcategoryId ? pathById.get(m.subcategoryId) ?? m.subcategory : null}));
  return <AllModels key={cat + ":" + selected} rows={withPaths} categoryFacets={categories} initialCategory={category?.id ?? ""} initialSubcategory={selected} />;
}

export default function ModelsPage({ searchParams }: { searchParams: Params }) {
  return <div className="mx-auto w-full max-w-[1600px] space-y-5"><CatalogTabs active="models"/>
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content searchParams={searchParams} />
    </Suspense>
  </div>;
}
