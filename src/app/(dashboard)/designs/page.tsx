import { Suspense } from "react";
import { connection } from "next/server";
import { DesignSections } from "@/components/designs/design-sections";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";

async function DesignsContent() {
  await connection();
  await requireSession();
  const [{ t }, sections] = await Promise.all([
    getT(),
    prisma.section.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, code: true, isActive: true,
        _count: { select: { skus: true } },
        skus: {
          where: { files: { some: { status: "uploaded", driveFileId: { not: null } } } },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          take: 4,
          select: { id: true },
        },
      },
    }),
  ]);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.designs")}</h1>
        <p className="text-muted-foreground">{t("designLibrary.subtitle")}</p>
      </div>
      <DesignSections sections={sections.map((s) => ({
        id: s.id, name: s.name, code: s.code, isActive: s.isActive,
        skuCount: s._count.skus, previewSkuIds: s.skus.map((sku) => sku.id),
      }))} />
    </>
  );
}

export default function DesignsPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <DesignsContent />
      </Suspense>
    </div>
  );
}
