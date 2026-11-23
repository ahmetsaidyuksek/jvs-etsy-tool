import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { EtsyBadge } from "@/components/sections/sections-manager";
import { SectionTagsCard } from "@/components/sections/section-tags-card";
import { SectionTabs } from "@/components/section-tabs";
import { SyncButton } from "@/components/sync/sync-button";
import { SectionSkuGrid } from "@/components/skus/section-sku-grid";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { getSection } from "@/lib/repositories/sections";
import { listSkuCards } from "@/lib/repositories/skus";

// Dinamik rota: blocking (profiles/[id] ile aynı desen).
export const instant = false;

async function Skus({ sectionId }: { sectionId: string }) {
  const { t } = await getT();
  const skus = await listSkuCards(sectionId);
  if (skus.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        {t("sections.page.emptyBefore")}{" "}
        <Link href="/yeni-urun" className="underline underline-offset-4">
          {t("sections.page.emptyLink")}
        </Link>{" "}
        {t("sections.page.emptyAfter")}
      </div>
    );
  }
  return <SectionSkuGrid skus={skus} sectionId={sectionId} />;
}

export default async function SectionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { t } = await getT();
  const { id } = await params;
  const section = await getSection(id);
  if (!section) notFound();

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {section.name}
            <Badge variant="outline" className="font-mono">
              {section.code}
            </Badge>
            <EtsyBadge linked={section.etsySectionId !== null} origin={section.origin} />
          </h1>
          <p className="text-muted-foreground">
            <Link href="/bolumler" className="hover:underline">
              {t("sections.page.back")}
            </Link>
            {" · "}
            {t("sections.page.meta", { count: section.skuCount })} <span className="font-mono">{section.nextSkuCode}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SyncButton kind="designs" scope={`section:${section.id}`} label={t("sections.page.syncDesigns")} disabledReason={section.driveFolderId ? null : t("sections.page.noDriveFolderReason")} />
          {section.driveFolderId ? (
            <a
              href={`https://drive.google.com/drive/folders/${section.driveFolderId}`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "outline" })}
            >
              <ExternalLink /> {t("sections.openInDrive")}
            </a>
          ) : (
            <Link href="/bolumler" className={buttonVariants({ variant: "outline" })}>
              {t("sections.page.noDriveFolder")}
            </Link>
          )}
        </div>
      </div>
      <SectionTabs
        ariaLabel={t("sections.page.tabsAria")}
        tabs={[
          {
            id: "skular",
            label: t("sections.page.tabSkus"),
            badge: section.skuCount,
            content: (
              <Suspense fallback={<Skeleton className="h-96 w-full" />}>
                <Skus sectionId={section.id} />
              </Suspense>
            ),
          },
          {
            id: "etiketler",
            label: t("sections.page.tabTags"),
            badge: section.tags.length,
            content: <SectionTagsCard key={section.tags.join("|")} sectionId={section.id} initial={section.tags} />,
          },
        ]}
      />
    </div>
  );
}
