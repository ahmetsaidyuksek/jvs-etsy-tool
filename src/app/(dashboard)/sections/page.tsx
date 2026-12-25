import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "@/components/ui/navigation-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getBusinessScope } from "@/lib/business-scope";
import { platformPrisma, prisma } from "@/lib/db";
import { getEtsy } from "@/lib/etsy";
import { getT } from "@/lib/i18n/server";
import { readSectionSnapshot, validateShopSections } from "@/lib/sections/remote";
import { mapFolder, refreshSections } from "./marketplace-actions";

type Search = Promise<Record<string, string | string[] | undefined>>;

async function SectionsContent({ searchParams }: { searchParams: Search }) {
  await connection();
  const session = await requireOwnerWorkspaceSession();
  const { t, locale } = await getT();
  const { shop, workspaceId } = await getBusinessScope();
  if (!shop) return <p>{t("sections.selectTarget")}</p>;

  const query = await searchParams;
  const [snapshot, folders, review] = await Promise.all([
    readSectionSnapshot(workspaceId, shop.id),
    prisma.section.findMany({
      select: { id: true, name: true, code: true, etsySectionId: true },
      orderBy: { name: "asc" },
    }),
    session.role === "owner" ? platformPrisma.section.findMany({
      where: { workspaceId, homeShopId: "" }, select: { id: true, code: true, name: true, etsySectionId: true },
      orderBy: { name: "asc" },
    }) : [],
  ]);
  const rows = snapshot?.sections ?? [];
  const available = folders.filter(folder => !folder.etsySectionId);
  const missing = folders.filter(folder => folder.etsySectionId && !rows.some(row => row.id === folder.etsySectionId));
  const compareUrl = "/sections?compare=" + encodeURIComponent(shop.id);
  const compare = query.compare === shop.id || (!snapshot && !query.failed);
  let failed = query.failed === "1";
  let live = null;
  if (compare) {
    try {
      live = validateShopSections(await (await getEtsy()).getShopSections(), shop.etsyShopId);
    } catch {
      failed = true;
    }
  }
  const changes = live && [
    ...live.filter(row => !rows.some(old => old.id === row.id)).map(row => ({ ...row, state: t("sections.newRemote") })),
    ...live.filter(row => rows.some(old => old.id === row.id && old.title !== row.title)).map(row => ({ ...row, state: t("sections.renamedRemote") })),
    ...rows.filter(old => !live.some(row => old.id === row.id)).map(row => ({ ...row, state: t("sections.removedRemote") })),
  ];

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("sections.remoteTitle")} · {shop.name ?? shop.etsyShopId}</h1>
        <p className="text-sm text-muted-foreground">{snapshot
          ? t("sections.lastPull") + " · " + new Date(snapshot.fetchedAt).toLocaleString(locale, { timeZone: "UTC" }) + " UTC"
          : t("sections.noData")}</p>
      </div>
      <form action={refreshSections.bind(null, shop.id)} className="flex flex-wrap items-center gap-2">
        <Link href="/designs?view=folders" className={buttonVariants({ variant:"outline" })}>{t("sections.folders")}</Link>
        <Link href={compareUrl} prefetch={false} className={buttonVariants({ variant:"outline" })}>{t("sections.compare")}</Link>
        <Button type="submit">{t("sections.reload")}</Button>
      </form>
    </div>
    {failed && <p role="alert" className="text-destructive">{t("sections.pullError")}</p>}
    {query.failed === "mapping" && <p role="alert" className="text-destructive">{t("sections.mappingError")}</p>}
    {changes && <div className="space-y-2 rounded-lg border p-4 text-sm">
      <h2 className="font-semibold">{t("sections.compare")} · Etsy ({live?.length})</h2>
      {changes.length === 0 && <p>{t(snapshot ? "sections.noDiff" : "sections.emptyShop")}</p>}
      {changes.map(row => <p key={row.id}>{row.state} · {row.title} #{row.id}</p>)}
    </div>}
    {snapshot && rows.length === 0 && <p>{t("sections.emptyShop")}</p>}
    {snapshot && <div className="divide-y rounded-lg border">
      {rows.map(row => {
        const linked = folders.find(folder => folder.etsySectionId === row.id);
        return <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div><p className="font-medium">{row.title}</p><p className="text-xs text-muted-foreground">#{row.id}</p></div>
          {linked ? <form action={mapFolder.bind(null, shop.id, row.id, true)} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="folder" value={linked.id}/>
            <Link href={`/sections/${linked.id}`} className="underline">{linked.name} · {linked.code}</Link>
            <Button variant="outline" size="sm" type="submit">{t("sections.unlinkFolder")}</Button>
          </form> : available.length > 0 && <form action={mapFolder.bind(null, shop.id, row.id, false)} className="flex flex-wrap items-center gap-2">
            <select className="max-w-full rounded-md border bg-background px-3 py-1 text-sm" required name="folder" defaultValue="" aria-label={t("sections.mapping") + " · " + row.title}>
              <option disabled value="">{t("sections.mapping")}</option>
              {available.map(folder => <option key={folder.id} value={folder.id}>{folder.name} · {folder.code}</option>)}
            </select>
            <Button variant="outline" size="sm" type="submit">{t("sections.linkFolder")}</Button>
          </form>}
        </div>;
      })}
      {missing.map(folder => <form key={folder.id} action={mapFolder.bind(null, shop.id, folder.etsySectionId!, true)} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <input type="hidden" name="folder" value={folder.id}/>
        <p>{t("sections.removedRemote")} · #{folder.etsySectionId} · {folder.name}</p>
        <Button variant="outline" size="sm" type="submit">{t("sections.unlinkFolder")}</Button>
      </form>)}
    </div>}
    {[{ title: t("sections.unlinked"), items: available }, { title: t("sections.unassigned"), items: review }].map(group =>
      <details key={group.title} className="rounded-lg border p-4 text-sm">
        <summary className="cursor-pointer font-medium">{group.title} ({group.items.length})</summary>
        <ul>{group.items.map(folder => <li key={folder.id} className="mt-2">{folder.name} · {folder.code} {folder.etsySectionId && "#" + folder.etsySectionId}</li>)}</ul>
      </details>
    )}
  </>;
}

function SectionsPage({ searchParams }: { searchParams: Search }) {
  return <div className="mx-auto w-full max-w-[1800px] space-y-6">
    <Suspense fallback={<Skeleton className="h-72 w-full" />}><SectionsContent searchParams={searchParams}/></Suspense>
  </div>;
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/sections" {...props} owner={()=><SectionsPage {...props}/>}/>;
}
