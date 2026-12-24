import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { EtsyCatalogTree } from "@/components/catalog/etsy-catalog-tree";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { listCategories } from "@/lib/brand-catalog/tree";
import { listSubcategories } from "@/lib/brand-catalog/subcategories";
import { loadTaxonomyTree } from "@/lib/etsy/load-options";

type Params = Promise<{ cat?: string }>;
async function Content({ searchParams }: { searchParams: Params }) {
  await connection();
  await requireOwnerWorkspaceSession();
  const { cat } = await searchParams;
  const [nodes, categories] = await Promise.all([loadTaxonomyTree().catch(() => []), listCategories()]);
  const selected = cat ? categories.find((c) => c.id === cat && c.taxonomyId !== null) : undefined;
  if (cat && !selected) notFound();
  const existing = selected ? await listSubcategories(selected.id) : categories;
  return <EtsyCatalogTree initialNodes={nodes} existing={existing.map(({ id, name, taxonomyId }) => ({ id, name, taxonomyId }))} destination={selected ? { id: selected.id, name: selected.name, taxonomyId: selected.taxonomyId! } : null} />;
}

export default function EtsyCatalogPage({ searchParams }: { searchParams: Params }) {
  return <div className="mx-auto w-full max-w-[1600px]">
    <Suspense fallback={<Skeleton className="h-96 w-full" />}><Content searchParams={searchParams} /></Suspense>
  </div>;
}
