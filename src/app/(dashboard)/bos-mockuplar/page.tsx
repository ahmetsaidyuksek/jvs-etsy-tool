import { connection } from "next/server";
import { Suspense } from "react";
import { LibraryClient } from "@/components/mockup-library/library-client";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionInfo } from "@/lib/drive";
import { getLibraryState } from "@/lib/mockup-library/service";
import { getMockupOptions } from "@/lib/settings";

async function LibraryContent() {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [state, options, drive] = await Promise.all([getLibraryState(), getMockupOptions(), getConnectionInfo()]);
  return <LibraryClient initial={state} options={options} driveConnected={drive !== null} />;
}

export default function MockupLibraryPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Boş Mockuplar</h1>
        <p className="text-muted-foreground">
          Tüm profillerin ortak boş tişört fotoğrafı kütüphanesi: renkler, tişört türü / cinsiyet / tasarım yeri / görünüm bilgileri ve baskı kutuları burada tutulur; profiller buradan mockup seçer.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <LibraryContent />
      </Suspense>
    </div>
  );
}
