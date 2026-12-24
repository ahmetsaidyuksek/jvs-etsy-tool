import Link from "@/components/ui/navigation-link";
import { notFound } from "next/navigation";
import { ArrowLeft, Upload } from "lucide-react";
import { SkuGrid } from "@/components/skus/sku-grid";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { listSkuCards } from "@/lib/repositories/skus";

export const instant = false;

export default async function DesignSectionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOwnerWorkspaceSession();
  const { id } = await params;
  const [{ t }, section] = await Promise.all([
    getT(),
    prisma.section.findUnique({ where: { id }, select: { id: true, name: true, code: true, isActive: true } }),
  ]);
  if (!section) notFound();
  const skus = await listSkuCards(section.id);

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Link href="/designs" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {t("designLibrary.back")}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {section.name} <Badge variant="outline" className="font-mono">{section.code}</Badge>
            {!section.isActive && <Badge variant="secondary">{t("sections.inactive")}</Badge>}
          </h1>
          <p className="text-muted-foreground">{t("designLibrary.skuCount", { count: skus.length })}</p>
        </div>
        {section.isActive && (
          <Link href={`/designs?view=upload&section=${encodeURIComponent(section.id)}`} className={buttonVariants({ variant: "outline" })}>
            <Upload /> {t("nav.items.upload")}
          </Link>
        )}
      </div>
      {skus.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{t("designLibrary.empty")}</p>
      ) : (
        <SkuGrid skus={skus} sectionId={section.id} showListingBadges={false} />
      )}
    </div>
  );
}
