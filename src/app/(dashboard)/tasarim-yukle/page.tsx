import { connection } from "next/server";
import { Suspense } from "react";
import { UploadClient } from "@/components/uploads/upload-client";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionInfo } from "@/lib/drive";
import { listSections } from "@/lib/repositories/sections";

async function UploadContent() {
  // Bölümler ve Drive bağlantısı her istekte okunur; derleme anında sabitlenmemeli.
  await connection();
  const [sections, drive] = await Promise.all([listSections(), getConnectionInfo()]);
  return (
    <UploadClient
      sections={sections
        .filter((s) => s.isActive)
        .map((s) => ({ id: s.id, name: s.name, code: s.code, nextSkuNumber: s.nextSkuNumber, freeSkuNumbers: s.freeSkuNumbers }))}
      driveConnected={drive !== null}
    />
  );
}

export default function UploadPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tasarım Yükle</h1>
        <p className="text-muted-foreground">
          Baskı dosyalarını toplu seçin; SKU&apos;lara gruplanıp doğrudan Google Drive&apos;a yüklenir.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <UploadContent />
      </Suspense>
    </div>
  );
}
