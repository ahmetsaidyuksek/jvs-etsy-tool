import Link from "@/components/ui/navigation-link";
import { notFound } from "next/navigation";
import { GeneratedMockupsCard } from "@/components/skus/generated-mockups-card";
import { SectionTabs } from "@/components/section-tabs";
import { SkuEditor } from "@/components/skus/sku-editor";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";
import { getSkuDetail, listGeneratedMockups } from "@/lib/repositories/skus";

// Dinamik rota: blocking (bolumler/[id] ile aynı desen).
export const instant = false;

export default async function SkuPage({ params }: { params: Promise<{ id: string; skuId: string }> }) {
  await requireOwnerWorkspaceSession();
  const { t } = await getT();
  const { id, skuId } = await params;
  const [detail, drive, sections, mockupGroups] = await Promise.all([
    getSkuDetail(skuId),
    getConnectionInfo(),
    prisma.section.findMany({
      where: { isActive: true, id: { not: id } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true },
    }),
    listGeneratedMockups(skuId),
  ]);
  if (!detail || detail.sectionId !== id) notFound();
  const { sku } = detail;
  const mockupTotal = mockupGroups.reduce((n, g) => n + g.items.length, 0);

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-semibold tracking-tight">{sku.code}</h1>
        <p className="text-muted-foreground">
          <Link href={`/sections/${detail.sectionId}`} className="hover:underline">
            {detail.sectionName}
          </Link>
          {" · "}
          {t("skus.card.designCount", { count: sku.designCount })}
        </p>
      </div>
      <SectionTabs
        ariaLabel={t("skus.page.tabsAria")}
        tabs={[
          {
            id: "tasarimlar",
            label: t("skus.page.tabDesigns"),
            badge: sku.designCount,
            content: (
              <SkuEditor
                sku={sku}
                sectionId={detail.sectionId}
                sectionName={detail.sectionName}
                driveConnected={drive !== null}
                notes={detail.notes}
                moveTargets={sections}
              />
            ),
          },
          ...(mockupTotal > 0
            ? [{ id: "mockuplar", label: t("skus.mockups.title"), badge: mockupTotal, content: <GeneratedMockupsCard groups={mockupGroups} /> }]
            : []),
        ]}
      />
    </div>
  );
}
