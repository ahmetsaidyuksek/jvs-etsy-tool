import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DesignGrid } from "@/components/designs/design-grid";
import { SyncButton } from "@/components/designs/sync-button";
import { requireSession } from "@/lib/auth";
import { isDriveConfigured } from "@/lib/drive/client";
import { listDesignCards } from "@/lib/repositories/designs";
import { getNiche } from "@/lib/repositories/niches";

// Dinamik rota: blocking (profiles/[id] ile aynı desen).
export const instant = false;

async function Designs({ nicheId }: { nicheId: string }) {
  const designs = await listDesignCards(nicheId);
  if (designs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Bu nişte henüz tasarım yok. Drive klasörüne PNG dosyaları ekleyip &quot;Senkronize et&quot; düğmesine basın.
      </div>
    );
  }
  return <DesignGrid designs={designs} />;
}

export default async function NichePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const niche = await getNiche(id);
  if (!niche) notFound();
  const configured = isDriveConfigured();

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            {niche.name}
            {!niche.isActive && <Badge variant="secondary">Pasif</Badge>}
          </h1>
          <p className="text-muted-foreground">
            <Link href="/niches" className="hover:underline">
              Nişlere dön
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`https://drive.google.com/drive/folders/${niche.driveFolderId}`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            <ExternalLink /> Drive&apos;da aç
          </a>
          <SyncButton nicheId={niche.id} label="Senkronize et" variant="default" disabled={!configured || !niche.isActive} />
        </div>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Designs nicheId={niche.id} />
      </Suspense>
    </div>
  );
}
