import { connection } from "next/server";
import { Suspense } from "react";
import { ProfileComposer, type ComposerModel } from "@/components/catalog/profile-composer";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { defaultStyleLabel } from "@/lib/brand-catalog/multi-profile";
import { listCatalogStyles } from "@/lib/brand-catalog/tree";

type SearchParams = Record<string, string | string[] | undefined>;

/** Katalog -> Profil olustur: bir ya da birden cok modelden profil (Style x Size x Color). */
async function Content({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireOwnerWorkspaceSession();
  const sp = await searchParams;
  const [styles, links, photos] = await Promise.all([
    listCatalogStyles(),
    prisma.catalogModelColor.findMany({ select: { modelId: true, color: { select: { name: true, hex: true, rank: true } } } }),
    prisma.modelMedia.groupBy({ by: ["modelId"], where: { include: true, status: "uploaded" }, _count: { _all: true } }),
  ]);
  const photoMap = new Map(photos.map((p) => [p.modelId, p._count._all]));
  const models: ComposerModel[] = styles.map((s) => {
    const cs = links.filter((l) => l.modelId === s.key).map((l) => l.color).sort((a, b) => a.rank - b.rank);
    return {
      id: s.key,
      category: s.category,
      brand: s.brand,
      code: s.style,
      name: s.name,
      defaultLabel: defaultStyleLabel(s),
      sizes: s.sizes,
      colorCount: cs.length,
      swatches: cs.slice(0, 10).map((c) => ({ name: c.name, hex: c.hex })),
      hasCosts: Object.keys(s.costs ?? {}).length > 0,
      photos: photoMap.get(s.key) ?? 0,
    };
  });
  const pre = typeof sp.model === "string" ? sp.model : null;
  return <ProfileComposer models={models} preselect={pre} />;
}

export default function ComposeProfilePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
