import { connection } from "next/server";
import { Suspense } from "react";
import { SectionsManager } from "@/components/sections/sections-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionInfo } from "@/lib/drive";
import { getConnectionStatus } from "@/lib/etsy";
import { listSections } from "@/lib/repositories/sections";

async function SectionsContent() {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [sections, etsy, drive] = await Promise.all([listSections(), getConnectionStatus(), getConnectionInfo()]);
  return <SectionsManager sections={sections} etsyConnected={etsy.connected} driveConnected={drive !== null} />;
}

export default function SectionsPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Bölümler</h1>
        <p className="text-muted-foreground">
          Etsy mağaza bölümleri ve içindeki tasarımlar (SKU). Her bölüm Drive&apos;da bir klasöre karşılık gelir.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <SectionsContent />
      </Suspense>
    </div>
  );
}
