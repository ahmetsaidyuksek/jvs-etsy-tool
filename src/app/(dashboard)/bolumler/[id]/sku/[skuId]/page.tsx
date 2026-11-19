import Link from "next/link";
import { notFound } from "next/navigation";
import { GeneratedMockupsCard } from "@/components/skus/generated-mockups-card";
import { SkuEditor } from "@/components/skus/sku-editor";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { getSkuDetail, listGeneratedMockups } from "@/lib/repositories/skus";

// Dinamik rota: blocking (bolumler/[id] ile aynı desen).
export const instant = false;

export default async function SkuPage({ params }: { params: Promise<{ id: string; skuId: string }> }) {
  await requireSession();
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="font-mono text-2xl font-semibold tracking-tight">{sku.code}</h1>
        <p className="text-muted-foreground">
          <Link href={`/bolumler/${detail.sectionId}`} className="hover:underline">
            {detail.sectionName}
          </Link>
          {" · "}
          {sku.designCount} tasarım
        </p>
      </div>
      <SkuEditor
        sku={sku}
        sectionId={detail.sectionId}
        sectionName={detail.sectionName}
        driveConnected={drive !== null}
        notes={detail.notes}
        moveTargets={sections}
      />
      <GeneratedMockupsCard groups={mockupGroups} />
    </div>
  );
}
