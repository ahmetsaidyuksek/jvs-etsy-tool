import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { HeaderCheck, RowCheck, SelectionProvider } from "@/components/trash/selection";
import Link from "@/components/ui/navigation-link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileRowActions } from "@/components/profiles/profile-row-actions";
import { ProfilesToolbar } from "@/components/profiles/profiles-toolbar";
import { getT } from "@/lib/i18n/server";
import { cellProfit } from "@/lib/profiles/matrix";
import { listCells, productCount } from "@/lib/variations/combos";
import { modelProductCap } from "@/lib/variations/limits";
import { getBusinessScope } from "@/lib/business-scope";
import { listProfiles } from "@/lib/repositories/profiles";
import { getFeeConfig } from "@/lib/settings";
import { getScope, profileIdsInScope } from "@/lib/scope/service";
import { ScopeBar } from "@/components/scope-bar";

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

async function ProfilesContent() {
  await requireOwnerWorkspaceSession();
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const { shop } = await getBusinessScope();
  const [allProfiles, fees, { t }, sc] = await Promise.all([listProfiles(), getFeeConfig(shop ? undefined : []), getT(), getScope()]);
  // Tur/marka kapsami: modellerinden biri kapsamda olan profiller
  const inScope = await profileIdsInScope(sc.modelIds);
  const profiles = inScope ? allProfiles.filter((p) => inScope.has(p.id)) : allProfiles;
  const bar = <ScopeBar scope={sc.scope} tree={sc.tree} />;

  if (profiles.length === 0) {
    return (
      <>
      {bar}
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">{t("profiles.list.emptyTitle")}</p>
        <p className="max-w-xl text-sm text-muted-foreground">{t("profiles.list.emptyHint")}</p>
        <Link href="/profiles/new" className={buttonVariants()}>
          <Plus /> {t("profiles.list.new")}
        </Link>
      </div>
      </>
    );
  }

  return (
    <SelectionProvider kind="profile">
      {bar}
      <div className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
        <HeaderCheck ids={profiles.map((p) => p.id)} />
        <span>{profiles.length}</span>
      </div>
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3" data-testid="profile-cards">
        {profiles.map((p) => {
          const cells = listCells(p.variationModel, { priceCents: p.price, costCents: p.baseCostCents });
          const prices = cells.map((c) => c.priceCents);
          const min = Math.min(...prices);
          const max = Math.max(...prices);
          const margins = cells
            .map((c) => cellProfit(c, p.buyerShippingCents, fees)?.marginPct)
            .filter((m): m is number => m != null);
          const margin = margins.length ? { min: Math.min(...margins), max: Math.max(...margins) } : null;
          const products = productCount(p.variationModel.variations);
          const overCap = products > modelProductCap(p.variationModel);
          const variations = p.variationModel.variations.map((v) => `${v.name} (${v.values.length})`).join(" · ");
          return (
            <li key={p.id} className="flex items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground">
              <div className="pt-0.5">
                <RowCheck id={p.id} label={p.name} />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/profiles/${p.id}`} className="block truncate font-medium hover:underline">
                      {p.name}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">{variations || t("profiles.list.noVariations")}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? t("profiles.list.active") : t("profiles.list.inactive")}</Badge>
                    <ProfileRowActions id={p.id} name={p.name} listingCount={p.listingCount} />
                  </div>
                </div>
                <dl className="grid grid-cols-4 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("profiles.list.price")}</dt>
                    <dd className="tabular-nums">{min === max ? usd(min) : `${usd(min)}–${usd(max)}`}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("profiles.list.products")}</dt>
                    <dd className={`tabular-nums ${overCap ? "text-destructive" : ""}`}>{products}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("profiles.list.margin")}</dt>
                    <dd className="tabular-nums">
                      {margin
                        ? `${margin.min.toFixed(0)}%${Math.round(margin.min) === Math.round(margin.max) ? "" : `–${margin.max.toFixed(0)}%`}`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("profiles.list.listings")}</dt>
                    <dd className="tabular-nums">{p.listingCount}</dd>
                  </div>
                </dl>
              </div>
            </li>
          );
        })}
      </ul>
    </SelectionProvider>
  );
}

function ProfilesSkeleton() {
  return <Skeleton className="h-72 w-full" />;
}

async function ProfilesHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("profiles.list.title")}</h1>
      <p className="text-muted-foreground">{t("profiles.list.subtitle")}</p>
    </div>
  );
}

function ProfilesPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Suspense fallback={<Skeleton className="h-12 w-72" />}>
          <ProfilesHeader />
        </Suspense>
        <ProfilesToolbar />
      </div>
      <Suspense fallback={<ProfilesSkeleton />}>
        <ProfilesContent />
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/profiles" {...props} owner={()=><ProfilesPage/>}/>;
}
