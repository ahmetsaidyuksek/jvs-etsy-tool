import { requireSession } from "@/lib/auth";
import { Suspense } from "react";
import { connection } from "next/server";
import { MockupFlow } from "@/components/mockup/mockup-flow";
import { Skeleton } from "@/components/ui/skeleton";
import { WizardReview } from "@/components/wizard/wizard-review";
import { WizardStepper } from "@/components/wizard/wizard-stepper";
import { WizardText } from "@/components/wizard/wizard-text";
import { WizardUpload } from "@/components/wizard/wizard-upload";
import { WizardPick } from "@/components/wizard/wizard-pick";
import { loadPickSections } from "@/lib/wizard/pick";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { getConnectionStatus } from "@/lib/etsy";
import { getT } from "@/lib/i18n/server";
import { loadMockupFlowData } from "@/lib/mockup/flow-data";
import { listSections } from "@/lib/repositories/sections";
import { loadWizardListings, resolveWizardListingIds } from "@/lib/wizard/listings";
import { parseWizardState, type WizardState } from "@/lib/wizard/state";

type SearchParams = Record<string, string | string[] | undefined>;

async function PickStep() {
  const [sections, drive] = await Promise.all([loadPickSections(), getConnectionInfo()]);
  return <WizardPick sections={sections} driveConnected={drive !== null} />;
}

async function UploadStep() {
  const [sections, drive] = await Promise.all([listSections(), getConnectionInfo()]);
  return (
    <WizardUpload
      sections={sections
        .filter((s) => s.isActive)
        .map((s) => ({ id: s.id, name: s.name, code: s.code, nextSkuNumber: s.nextSkuNumber, freeSkuNumbers: s.freeSkuNumbers }))}
      driveConnected={drive !== null}
    />
  );
}

async function MockupStep({ state }: { state: WizardState }) {
  // Yalnizca SKU'lar verildiyse bolum ilk SKU'dan bulunur
  let section = state.section;
  if (!section && state.skus.length > 0) {
    const first = await prisma.sku.findUnique({ where: { id: state.skus[0] }, select: { sectionId: true } });
    section = first?.sectionId;
  }
  const data = await loadMockupFlowData(section, state.skus);
  return (
    <MockupFlow
      key={`${data.selectedSectionId ?? "-"}:${data.preselectedSkuIds.join(",")}`}
      wizard
      preselectedSkuIds={data.preselectedSkuIds}
      sections={data.sections}
      selectedSectionId={data.selectedSectionId}
      skus={data.skus}
      profiles={data.profiles}
      profileUsage={data.profileUsage}
      googleConnected={data.googleConnected}
    />
  );
}

async function TextStep({ state }: { state: WizardState }) {
  const ids = await resolveWizardListingIds(state.listings, state.skus);
  const rows = await loadWizardListings(ids);
  // Ayni ilan kumesi icin (kaydedince yenilenen sunucu verisiyle) bileşen sifirlanir
  return <WizardText key={rows.map((r) => r.id).join(",")} rows={rows} state={state} />;
}

async function ReviewStep({ state }: { state: WizardState }) {
  const ids = await resolveWizardListingIds(state.listings, state.skus);
  const [rows, etsy] = await Promise.all([loadWizardListings(ids), getConnectionStatus()]);
  return <WizardReview rows={rows} state={state} connected={etsy.connected} />;
}

async function WizardBody({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireSession();
  await connection();
  const state = parseWizardState(await searchParams);
  const { t } = await getT();
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("wizard.title")}</h1>
        <p className="text-muted-foreground">{state.step === "pick" ? t("gen.subtitle") : t(`wizard.subtitle.${state.step}`)}</p>
      </div>
      <WizardStepper state={state} />
      <Suspense key={state.step} fallback={<Skeleton className="h-72 w-full" />}>
        {state.step === "pick" && <PickStep />}
        {state.step === "upload" && <UploadStep />}
        {state.step === "mockup" && <MockupStep state={state} />}
        {state.step === "text" && <TextStep state={state} />}
        {state.step === "review" && <ReviewStep state={state} />}
      </Suspense>
    </>
  );
}

export default function NewProductPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <WizardBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
