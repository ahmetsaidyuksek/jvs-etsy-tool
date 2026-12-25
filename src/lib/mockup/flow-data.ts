import { availableProfiles } from "@/lib/profiles/availability";
// Mockup akisinin (/mockup ve "Yeni urun" 2. adimi) sunucu verisi: bolumler, SKU'lar, profiller ve profil kullanim sayilari.
import "server-only";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { colorsWithoutMockup } from "@/lib/mockup-library/links";
import { effectiveColorValue } from "@/lib/mockup-library/types";
import { listProfiles } from "@/lib/repositories/profiles";
import { listSkuCards } from "@/lib/repositories/skus";
import type { SkuCardDTO } from "@/lib/sections/types";
import { listCells } from "@/lib/variations/combos";
import type { ProfileUsage } from "@/lib/wizard/profiles";
import type { MockupProfile, MockupSection } from "@/components/mockup/mockup-flow";
import { filterKnownIds } from "./preselect";

export type MockupFlowData = {
  sections: MockupSection[];
  selectedSectionId: string | null;
  skus: SkuCardDTO[];
  profiles: MockupProfile[];
  pendingProfiles: { id: string; name: string }[];
  googleConnected: boolean;
  /** Istekten gelen (dogrulanmis) on secili SKU kimlikleri */
  preselectedSkuIds: string[];
  profileUsage: ProfileUsage[];
};

export async function loadMockupFlowData(sectionParam: string | undefined, requestedSkuIds: readonly string[]): Promise<MockupFlowData> {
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
  const sections: MockupSection[] = sectionRows.map((s) => ({ id: s.id, name: s.name, code: s.code, readyCount: s._count.skus }));

  const selected = sectionParam ? sections.find((n) => n.id === sectionParam) : undefined;
  const skus: SkuCardDTO[] = selected ? await listSkuCards(selected.id, { readyOnly: true }) : [];

  // Bu bolumdeki (uygulamanin olusturdugu) ilanlarda profil kullanimi: akilli profil on secimi icin
  const usageRows = selected
    ? await prisma.listing.groupBy({
        by: ["profileId"],
        where: { sectionId: selected.id, origin: "app", profileId: { not: null } },
        _count: { _all: true },
      })
    : [];
  const profileUsage: ProfileUsage[] = usageRows.flatMap((r) => (r.profileId ? [{ profileId: r.profileId, count: r._count._all }] : []));

  const permitted = await availableProfiles(profiles.map(p => p.id));
  const activeProfiles: MockupProfile[] = profiles
    .filter((p) => p.isActive && !p.shopChoiceRequired && permitted.has(p.id))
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

  return {
    sections,
    selectedSectionId: selected?.id ?? null,
    skus,
    profiles: activeProfiles,
    pendingProfiles: profiles.filter(p => p.isActive && p.shopChoiceRequired && permitted.has(p.id)).map(({id, name}) => ({id, name})),
    googleConnected: connection !== null,
    // Yalnizca bu bolumdeki hazir SKU'lar kabul edilir; bilinmeyen kimlikler yok sayilir.
    preselectedSkuIds: filterKnownIds(requestedSkuIds, skus.map((k) => k.id)),
    profileUsage,
  };
}
