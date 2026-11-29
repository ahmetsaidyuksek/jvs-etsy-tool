import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui/skeleton";
import { WizardUpload } from "@/components/wizard/wizard-upload";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";
import { listSections } from "@/lib/repositories/sections";

/** Tasarim yukleme: baski dosyalari SKU'lara gruplanip dogrudan Drive'a gider. Mockup uretimi yalnizca Liste uret akisinda. */
async function UploadContent() {
  await connection();
  const [{ t }, sections, drive] = await Promise.all([getT(), listSections(), getConnectionInfo()]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.upload")}</h1>
        <p className="text-muted-foreground">{t("gen.uploadPageHint")}</p>
      </div>
      <WizardUpload
        sections={sections
          .filter((s) => s.isActive)
          .map((s) => ({ id: s.id, name: s.name, code: s.code, nextSkuNumber: s.nextSkuNumber, freeSkuNumbers: s.freeSkuNumbers }))}
        driveConnected={drive !== null}
      />
    </>
  );
}

export default function UploadPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <UploadContent />
      </Suspense>
    </div>
  );
}
