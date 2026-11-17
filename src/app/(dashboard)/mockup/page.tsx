import { listCells } from "@/lib/profiles/matrix";
import { Suspense } from "react";
import { MockupFlow, type MockupSection, type MockupProfile } from "@/components/mockup/mockup-flow";
import { Skeleton } from "@/components/ui/skeleton";
import type { SkuCardDTO } from "@/lib/sections/types";
import { prisma } from "@/lib/db";
import { listSkuCards } from "@/lib/repositories/skus";
import { listProfiles } from "@/lib/repositories/profiles";

type SearchParams = Record<string, string | string[] | undefined>;

async function MockupContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const sectionParam = typeof sp.section === "string" ? sp.section : undefined;

  const [sectionRows, profiles] = await Promise.all([
    prisma.section.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true, _count: { select: { skus: { where: { status: "ready" } } } } },
    }),
    listProfiles(),
  ]);
  const sections: MockupSection[] = sectionRows.map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    readyCount: s._count.skus,
  }));

  const selected = sectionParam ? sections.find((n) => n.id === sectionParam) : undefined;
  const skus: SkuCardDTO[] = selected ? await listSkuCards(selected.id, { readyOnly: true }) : [];

  const activeProfiles: MockupProfile[] = profiles
    .filter((p) => p.isActive)
    .map((p) => {
      const prices = listCells(p, p.colors).map((c) => c.priceCents);
      return {
        id: p.id,
        name: p.name,
        minPriceCents: prices.length ? Math.min(...prices) : p.price,
        maxPriceCents: prices.length ? Math.max(...prices) : p.price,
        sizeCount: p.sizes.length,
        colors: p.colors,
      };
    });

  return (
    <MockupFlow
      sections={sections}
      selectedSectionId={selected?.id ?? null}
      skus={skus}
      profiles={activeProfiles}
    />
  );
}

export default function MockupPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Mockup</h1>
        <p className="text-muted-foreground">
          Bölüm ve tasarım (SKU) seçin, profillerle eşleştirip taslak ilanları tek seferde oluşturun.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <MockupContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
