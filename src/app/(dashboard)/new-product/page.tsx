import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { getLocale } from "@/lib/i18n/server";
import { profileVariations } from "@/lib/i18n/dictionaries/profile-variations";
import { getBusinessScope } from "@/lib/business-scope";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { SelectShopButton } from "@/app/(accounts)/shops/select-shop-button";
import { currentShopState } from "@/lib/etsy/shop-view";
import { Store } from "lucide-react";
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
  const { shop } = await getBusinessScope();
  if (!shop) return <a href="/shops">Select an Etsy shop to create drafts.</a>;
  const data = await loadMockupFlowData(section, state.skus);
  const labels = profileVariations[await getLocale()];
  return (
    <>
    {!!data.pendingProfiles.length && <aside role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <p className="font-medium">{labels.pending}</p>
      <ul className="mt-2 flex flex-wrap gap-3">{data.pendingProfiles.map(profile => <li key={profile.id}>
        <a className="underline" href={"/profiles/" + encodeURIComponent(profile.id)}>{profile.name}</a>
      </li>)}</ul>
    </aside>}
    <MockupFlow
      key={`${data.selectedSectionId ?? "-"}:${data.preselectedSkuIds.join(",")}`}
      targetShopId={shop.id}
      wizard
      preselectedSkuIds={data.preselectedSkuIds}
      sections={data.sections}
      selectedSectionId={data.selectedSectionId}
      skus={data.skus}
      profiles={data.profiles}
      profileUsage={data.profileUsage}
      googleConnected={data.googleConnected}
    />
    </>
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
  await connection();
  const session = await requireOwnerWorkspaceSession();
  const { shop } = await getBusinessScope();
  const params = await searchParams;
  const { t } = await getT();
  if (!shop || params.choose === "1") {
    const active = (await currentShopState(session)).shops.filter(s => !s.archivedAt);
    return <div className="mx-auto max-w-xl space-y-5 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t("wizard.title")}</h1>
      <h2 className="font-medium">{t("shops.choose")}</h2>
      <div className="divide-y rounded-xl border bg-card">
        {active.map(s => <div key={s.id} className="flex items-center gap-3 p-4">
          <Store className="size-5 text-muted-foreground" />
          <div className="mr-auto min-w-0"><div className="truncate font-medium">{s.name || s.etsyShopId}</div>
          <div className="text-xs text-muted-foreground">Etsy #{s.etsyShopId}</div></div>
          <SelectShopButton id={s.id} icon="open" label={t("shops.choose")} destination="/new-product" />
        </div>)}
        {!active.length && <div className="p-4">{t("shops.firstDescription")}</div>}
      </div>
      <a href="/shops?view=manage" className="text-sm underline">{t("shops.manage")}</a>
    </div>;
  }
  const state = parseWizardState(params);
  return (
    <>
      <div>
        <a className="text-sm font-medium underline" href="/new-product?choose=1">Target shop · {shop.name || shop.etsyShopId} (#{shop.etsyShopId})</a>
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

function NewProductPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <WizardBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/new-product" {...props} owner={()=><NewProductPage {...props}/>}/>;
}
