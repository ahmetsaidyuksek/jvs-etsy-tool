import { SyncButton } from "@/components/sync/sync-button";
import { listCells } from "@/lib/variations/combos";
import { filterKnownIds, parseSkuIdsParam } from "@/lib/mockup/preselect";
import { Suspense } from "react";
import { MockupFlow, type MockupSection, type MockupProfile } from "@/components/mockup/mockup-flow";
import { Skeleton } from "@/components/ui/skeleton";
import type { SkuCardDTO } from "@/lib/sections/types";
import { prisma } from "@/lib/db";
import { effectiveColorValue } from "@/lib/mockup-library/types";
import { colorsWithoutMockup } from "@/lib/mockup-library/links";
import { getConnectionInfo } from "@/lib/drive";
import { listSkuCards } from "@/lib/repositories/skus";
import { listProfiles } from "@/lib/repositories/profiles";

type SearchParams = Record<string, string | string[] | undefined>;

async function MockupContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const sectionParam = typeof sp.section === "string" ? sp.section : undefined;

  const [sectionRows, profiles, connection, mockupRows, mediaRows] = await Promise.all([
    prisma.section.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true, _count: { select: { skus: { where: { status: "ready" } } } } },
    }),
    listProfiles(),
    getConnectionInfo(),
    // Profile bagli, yuklenmis kutuphane mockup'lari (etkin renk = baglanti degeri ya da mockup rengi adi)
    prisma.profileMockupLink.findMany({
      where: { libraryMockup: { status: "uploaded", driveFileId: { not: null } } },
      select: { profileId: true, colorValue: true, libraryMockup: { select: { color: { select: { name: true } } } } },
    }),
    prisma.profileMedia.findMany({ where: { status: "uploaded", driveFileId: { not: null } }, select: { profileId: true, kind: true } }),
  ]);
  const linkRows = mockupRows.map((m) => ({ profileId: m.profileId, colorValue: effectiveColorValue(m.colorValue, m.libraryMockup.color.name) }));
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
      const prices = listCells(p.variationModel, { priceCents: p.price, costCents: p.baseCostCents }).map((c) => c.priceCents);
      const shadeOf = new Map(p.colors.map((c) => [c.value, c.shade]));
      const mine = linkRows.filter((m) => m.profileId === p.id);
      const media = mediaRows.filter((m) => m.profileId === p.id);
      return {
        id: p.id,
        name: p.name,
        minPriceCents: prices.length ? Math.min(...prices) : p.price,
        maxPriceCents: prices.length ? Math.max(...prices) : p.price,
        sizeCount: p.sizes.length,
        colors: p.colors,
        mockupCount: mine.length,
        missingColors: colorsWithoutMockup(p.colors.map((c) => c.value), mine),
        lightMockups: mine.filter((m) => shadeOf.get(m.colorValue) === "light").length,
        darkMockups: mine.filter((m) => shadeOf.get(m.colorValue) === "dark").length,
        fixedCount: media.filter((m) => m.kind === "photo").length,
        hasVideo: media.some((m) => m.kind === "video"),
      };
    });

  // On secim (?skus=a,b): yalnizca bu bolumdeki hazir SKU'lar kabul edilir; bilinmeyen kimlikler yok sayilir.
  const preselectedSkuIds = filterKnownIds(
    parseSkuIdsParam(sp.skus),
    skus.map((k) => k.id),
  );

  return (
    <MockupFlow
      key={`${selected?.id ?? "-"}:${preselectedSkuIds.join(",")}`}
      preselectedSkuIds={preselectedSkuIds}
      sections={sections}
      selectedSectionId={selected?.id ?? null}
      skus={skus}
      profiles={activeProfiles}
      googleConnected={connection !== null}
    />
  );
}

export default function MockupPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mockup</h1>
          <p className="text-muted-foreground">
            Bölüm, tasarım (SKU) ve profil seçin; mockup görsellerini tarayıcıda üretip ilana girecekleri seçin ve taslak ilanları oluşturun.
          </p>
        </div>
        <SyncButton kind="generated-mockups" label="Üretilen mockupları Drive'da kontrol et" />
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <MockupContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
