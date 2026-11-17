import { Suspense } from "react";
import { MockupFlow, type MockupNiche, type MockupProfile } from "@/components/mockup/mockup-flow";
import { Skeleton } from "@/components/ui/skeleton";
import type { DesignCardDTO } from "@/components/designs/types";
import { listDesignCards } from "@/lib/repositories/designs";
import { listNiches } from "@/lib/repositories/niches";
import { listProfiles } from "@/lib/repositories/profiles";

type SearchParams = Record<string, string | string[] | undefined>;

async function MockupContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const nicheParam = typeof sp.niche === "string" ? sp.niche : undefined;

  const [niches, profiles] = await Promise.all([listNiches(), listProfiles()]);
  const activeNiches: MockupNiche[] = niches
    .filter((n) => n.isActive)
    .map((n) => ({
      id: n.id,
      name: n.name,
      designCount: n.designCount,
      lastSyncedAt: n.lastSyncedAt ? n.lastSyncedAt.toISOString() : null,
    }));

  const selected = nicheParam ? activeNiches.find((n) => n.id === nicheParam) : undefined;
  const designs: DesignCardDTO[] = selected
    ? (await listDesignCards(selected.id)).filter((d) => !d.isMissing)
    : [];

  const activeProfiles: MockupProfile[] = profiles
    .filter((p) => p.isActive)
    .map((p) => {
      const prices = p.sizes.map((s) => s.priceCents ?? p.price);
      return {
        id: p.id,
        name: p.name,
        titleSuffix: p.titleSuffix,
        minPriceCents: prices.length ? Math.min(...prices) : p.price,
        maxPriceCents: prices.length ? Math.max(...prices) : p.price,
        sizeCount: p.sizes.length,
        colors: p.colors,
      };
    });

  return (
    <MockupFlow
      niches={activeNiches}
      selectedNicheId={selected?.id ?? null}
      designs={designs}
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
          Niş ve tasarım seçin, profillerle eşleştirip taslak ilanları tek seferde oluşturun.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <MockupContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
