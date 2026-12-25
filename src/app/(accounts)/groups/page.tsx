import { Suspense } from "react";
import { parseRule } from "@/lib/tag-rules";
import { Tag } from "lucide-react";
import { tagLabels } from "@/lib/i18n/dictionaries/tags";
import { tagState } from "@/lib/tag-editor";
import { ResourceTags } from "./resource-tags";
import {buttonVariants} from "@/components/ui/button";
import Link from "@/components/ui/navigation-link";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccountSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { platformPrisma } from "@/lib/db";
import { resourceNames } from "@/lib/resource-library";
import { groupRevision,tagReferences } from "@/lib/shop-group-editor";
import { idsOf } from "@/lib/shop-groups";
import { currentShopState } from "@/lib/etsy/shop-view";
import { authorizeShopSession } from "@/lib/etsy/shop-registry";
import { SelectShopButton } from "../shops/select-shop-button";
import { GroupForm, NewGroup } from "./group-form";

type Params = Promise<{ id?: string; saved?: string; deleted?: string;tab?:string;kind?:string;tag?:string }>;

async function Groups({ searchParams }: { searchParams: Params }) {
  const session = await requireAccountSession();
  const { workspaceId } = session;
  const [{ t,locale }, query, { view }] = await Promise.all([getT(), searchParams, currentShopState(session)]);
  const d=tagLabels[locale],resources=query.tab==="resources";
  const header=<header className="space-y-3">
    <h1 className="text-2xl font-semibold tracking-tight">{d.tags}</h1>
    {view.shared && <p className="text-sm text-muted-foreground">{session.workspaceName}</p>}
    <nav className="flex flex-wrap gap-2">
      <Link href="/groups" className={buttonVariants({variant:resources?"outline":"default"})}>{d.shops}</Link>
      <Link href="/groups?tab=resources" className={buttonVariants({variant:resources?"default":"outline"})}>{d.rules}</Link>
    </nav>
  </header>;
  if(resources){
    const data=await platformPrisma.$transaction(tx=>tagState(tx,session),{timeout:20000});
    return <div className="mx-auto max-w-6xl space-y-5">{header}
      <ResourceTags data={data} kind={query.kind} initialTag={query.tag}/>
    </div>;
  }
  const catalog=await platformPrisma.catalogCategory.findMany({where:{workspaceId},orderBy:{name:"asc"},
    select:{name:true,subcategories:{where:{workspaceId},select:{name:true}},brands:{where:{workspaceId},select:{name:true}}}});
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
    const rows=await tagReferences(tx,workspaceId,current.id);
    const names = rows.length ? await resourceNames(tx, workspaceId) : new Map<string, string>();
    const affected = rows.filter(r=>r.target.startsWith("group:") || parseRule(r.target)?.tags.includes(current.id));
    const fileIds = affected.filter(r=>r.kind==="SkuFile").map(r=>r.resourceId);
    const designIds = affected.filter(r=>r.kind==="SkuDesign").map(r=>r.resourceId);
    if(fileIds.length)for(const f of await tx.skuFile.findMany({where:{workspaceId,id:{in:fileIds}},select:{id:true,fileName:true}}))names.set("SkuFile:"+f.id,f.fileName);
    if(designIds.length)for(const f of await tx.skuDesign.findMany({where:{workspaceId,id:{in:designIds}},select:{id:true,originalName:true,number:true}}))names.set("SkuDesign:"+f.id,f.originalName||"#"+f.number);
    const grants = affected.map(r => r.kind + " · " + (names.get(r.kind + ":" + r.resourceId) ?? r.resourceId));
    const selected = { id: current.id, name: current.name, shopIds: ids, version: groupRevision(current, rows), linked:!!rows.length, preserve:affected.every(r=>r.target.startsWith("group:")), grants };
    return { groups, selected, members, grants };
  });
  const shops = members.map(s => ({ id: s.id, name: s.name ?? "#" + s.etsyShopId, archived: !!s.archivedAt }));
  return <main className="mx-auto max-w-6xl space-y-6">
    {header}
    <p className="text-sm text-muted-foreground">{d.hint}</p>
    {(query.saved || query.deleted) && <p role="status" className="rounded-lg border bg-primary/5 p-3 text-sm">{t(query.saved ? "shopGroups.saved" : "shopGroups.deleted")}</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <Card><CardContent className="space-y-5 pt-5">
        <NewGroup key={groups.length} names={groups.map(g=>g.name)} catalog={catalog.flatMap(c=>[c.name,...c.subcategories.map(s=>c.name+" / "+s.name)])}
          brands={catalog.flatMap(c=>c.brands.map(b=>b.name))}/>
        {!!groups.length && <nav className="border-t pt-3 space-y-1">
          {groups.map(g => <Link key={g.id} href={"/groups?id=" + encodeURIComponent(g.id)}
            aria-current={selected?.id === g.id ? "page" : undefined}
            className="flex gap-2 items-center rounded-lg p-2 hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold text-sm">
            <Tag className="size-4 shrink-0"/><span className="flex-1 truncate">{g.name}</span>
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
