import { Suspense } from "react";
import { connection } from "next/server";
import { EtsyCatalogTree } from "@/components/catalog/etsy-catalog-tree";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/brand-catalog/tree";
import { loadTaxonomyTree } from "@/lib/etsy/load-options";

async function Content() {
  await connection();
  await requireSession();
  const [nodes, categories] = await Promise.all([loadTaxonomyTree().catch(() => []), listCategories()]);
  return <EtsyCatalogTree initialNodes={nodes} initialCategories={categories.map(({ id, name, taxonomyId }) => ({ id, name, taxonomyId }))} />;
}

export default function EtsyCatalogPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content />
      </Suspense>
    </div>
  );
}
