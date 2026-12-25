import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { connection } from "next/server";
import { Suspense } from "react";
import { LibraryClient } from "@/components/mockup-library/library-client";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";
import { getLibraryState, listCatalogModelOptions, listSectionNames } from "@/lib/mockup-library/service";
import { getMockupOptions } from "@/lib/settings";
import type { BrowserTree } from "@/components/mockup-library/mockup-browser";
import { listCatalogStyles } from "@/lib/brand-catalog/tree";

async function LibraryContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireOwnerWorkspaceSession();
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [state, options, drive, allModels, sectionNames, styles] = await Promise.all([getLibraryState(), getMockupOptions(), getConnectionInfo(), listCatalogModelOptions(), listSectionNames(), listCatalogStyles()]);
  // Kartli gezinti agaci: Tur -> Marka -> Model (modelin renkleriyle)
  const colorIdsOf = new Map(allModels.map((m) => [m.id, m.colorIds]));
  const tree: BrowserTree = [];
  for (const st of styles) {
    let cat = tree.find((c) => c.id === st.categoryId);
    if (!cat) tree.push((cat = { id: st.categoryId, name: st.category, brands: [] }));
    let br = cat.brands.find((b) => b.id === st.brandId);
    if (!br) cat.brands.push((br = { id: st.brandId, name: st.brand, models: [] }));
    br.models.push({ id: st.key, label: [st.style, st.name].filter(Boolean).join(" – "), colorIds: colorIdsOf.get(st.key) ?? [] });
  }
  const models = allModels;
  const color = (await searchParams).color;
  return (
    <div className="space-y-4">
      <LibraryClient tree={tree} initial={state} options={{ ...options, models, sectionNames }} driveConnected={drive !== null} initialColor={typeof color === "string" ? color : ""} />
    </div>
  );
}

async function LibraryHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("mlib.title")}</h1>
      <p className="text-muted-foreground">{t("mlib.subtitle")}</p>
    </div>
  );
}

function MockupLibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <LibraryHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <LibraryContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/mockup-templates" {...props} owner={()=><MockupLibraryPage {...props}/>}/>;
}
