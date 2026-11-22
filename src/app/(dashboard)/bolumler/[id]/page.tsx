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
import { getSection } from "@/lib/repositories/sections";
import { listSkuCards } from "@/lib/repositories/skus";

// Dinamik rota: blocking (profiles/[id] ile aynı desen).
export const instant = false;

async function Skus({ sectionId }: { sectionId: string }) {
  const skus = await listSkuCards(sectionId);
  if (skus.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Henüz tasarım yok —{" "}
        <Link href="/tasarim-yukle" className="underline underline-offset-4">
          Tasarım Yükle
        </Link>{" "}
        sayfasından yükleyin.
      </div>
    );
  }
  return <SectionSkuGrid skus={skus} sectionId={sectionId} />;
}

export default async function SectionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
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
              Bölümlere dön
            </Link>
            {" · "}
            {section.skuCount} SKU · sıradaki SKU <span className="font-mono">{section.nextSkuCode}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SyncButton kind="designs" scope={`section:${section.id}`} label="Tasarım dosyalarını senkronla" disabledReason={section.driveFolderId ? null : "Drive klasörü yok."} />
          {section.driveFolderId ? (
            <a
              href={`https://drive.google.com/drive/folders/${section.driveFolderId}`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "outline" })}
            >
              <ExternalLink /> Drive&apos;da aç
            </a>
          ) : (
            <Link href="/bolumler" className={buttonVariants({ variant: "outline" })}>
              Drive klasörü yok (Bölümler&apos;den oluşturun)
            </Link>
          )}
        </div>
      </div>
      <SectionTabs
        ariaLabel="Bölüm içeriği"
        tabs={[
          {
            id: "skular",
            label: "SKU'lar",
            badge: section.skuCount,
            content: (
              <Suspense fallback={<Skeleton className="h-96 w-full" />}>
                <Skus sectionId={section.id} />
              </Suspense>
            ),
          },
          {
            id: "etiketler",
            label: "Etiket kütüphanesi",
            badge: section.tags.length,
            content: <SectionTagsCard key={section.tags.join("|")} sectionId={section.id} initial={section.tags} />,
          },
        ]}
      />
    </div>
  );
}
