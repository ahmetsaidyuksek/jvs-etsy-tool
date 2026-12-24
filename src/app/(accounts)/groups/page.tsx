import { Suspense } from "react";
import { FolderTree } from "lucide-react";
import Link from "@/components/ui/navigation-link";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccountSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { platformPrisma } from "@/lib/db";
import { resourceNames } from "@/lib/resource-library";
import { groupRevision } from "@/lib/shop-group-editor";
import { idsOf } from "@/lib/shop-groups";
import { currentShopState } from "@/lib/etsy/shop-view";
import { authorizeShopSession } from "@/lib/etsy/shop-registry";
import { SelectShopButton } from "../shops/select-shop-button";
import { GroupForm, NewGroup } from "./group-form";

type Params = Promise<{ id?: string; saved?: string; deleted?: string }>;

async function Groups({ searchParams }: { searchParams: Params }) {
  const session = await requireAccountSession();
  const { workspaceId } = session;
  const [{ t }, query, { view }] = await Promise.all([getT(), searchParams, currentShopState(session)]);
  const { groups, selected, members } = await platformPrisma.$transaction(async tx => {
    await authorizeShopSession(tx, session);
    const groups = await tx.shopGroup.findMany({ where: { workspaceId }, orderBy: { name: "asc" } });
    const current = groups.find(g => g.id === (query.id ?? view.groupId)) ?? groups[0];
    if (!current) return { groups, selected: null, members: [], grants: [] };
    const ids = idsOf(current.shopIds);
    const members = await tx.authWorkspaceShop.findMany({
      where: { workspaceId, OR: [{ archivedAt: null }, { id: { in: ids } }] },
      select: { id: true, name: true, etsyShopId: true, archivedAt: true }, orderBy: { name: "asc" },
    });
    const rows = await tx.resourceGrant.findMany({
      where: { workspaceId, target: "group:" + current.id }, select: { kind: true, resourceId: true },
    });
    const names = rows.length ? await resourceNames(tx, workspaceId) : new Map<string, string>();
    const grants = rows.map(r => r.kind + " · " + (names.get(r.kind + ":" + r.resourceId) ?? r.resourceId));
    const selected = { id: current.id, name: current.name, shopIds: ids, version: groupRevision(current, rows), grants };
    return { groups, selected, members, grants };
  });
  const shops = members.map(s => ({ id: s.id, name: s.name ?? "#" + s.etsyShopId, archived: !!s.archivedAt }));
  return <main className="mx-auto max-w-6xl space-y-6">
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">{t("shopGroups.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("shopGroups.description")}</p>
    </header>
    {(query.saved || query.deleted) && <p role="status" className="rounded-lg border bg-primary/5 p-3 text-sm">{t(query.saved ? "shopGroups.saved" : "shopGroups.deleted")}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <Card><CardContent className="space-y-5 pt-5">
        <NewGroup/>
        {!!groups.length && <nav className="border-t pt-3 space-y-1">
          {groups.map(g => <Link key={g.id} href={"/groups?id=" + encodeURIComponent(g.id)}
            aria-current={selected?.id === g.id ? "page" : undefined}
            className="flex gap-2 items-center rounded-lg p-2 hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold text-sm">
            <FolderTree className="size-4 shrink-0"/><span className="flex-1 truncate">{g.name}</span>
            <span className="tabular-nums text-muted-foreground">{idsOf(g.shopIds).length}</span>
          </Link>)}
        </nav>}
      </CardContent></Card>
      <Card className="min-w-0">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="break-all">{selected?.name ?? t("shopGroups.settings")}</CardTitle>
          {selected && <SelectShopButton id={"group:" + selected.id} label={t("shopGroups.open")} icon="open" />}
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("shopGroups.sharedHint")}</p>
          {selected && <GroupForm key={selected.version} group={selected} shops={shops}/>}
        </CardContent>
      </Card>
    </div>
  </main>;
}

export default function GroupsPage({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<Skeleton className="h-72"/>}><Groups searchParams={searchParams}/></Suspense>;
}
