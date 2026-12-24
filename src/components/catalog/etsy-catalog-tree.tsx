"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, FolderTree, Plus, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { importEtsyCatalogCategoryAction, reloadEtsyCatalogTreeAction } from "@/app/(dashboard)/catalog/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { searchTaxonomyTree, type TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type LocalCategory = { id: string; name: string; taxonomyId: number | null };
const PAGE_SIZE = 48;

export function EtsyCatalogTree({ initialNodes, existing, destination }: {
  initialNodes: TaxonomyTreeNode[];
  existing: LocalCategory[];
  destination: { id: string; name: string; taxonomyId: number } | null;
}) {
  const t = useT();
  const router = useRouter();
  const [nodes, setNodes] = useState(initialNodes);
  const [parent, setParent] = useState<number | null>(destination?.taxonomyId ?? null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState<number | null>(null);
  const index = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const childCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const n of nodes) if (n.parentId !== null) counts.set(n.parentId, (counts.get(n.parentId) ?? 0) + 1);
    return counts;
  }, [nodes]);
  const linked = useMemo(() => new Map(existing.filter((c) => c.taxonomyId !== null).map((c) => [c.taxonomyId, c])), [existing]);
  const current = parent === null ? null : index.get(parent);
  const root = destination?.taxonomyId ?? null;
  const scoped = nodes.filter((n) => destination ? n.ancestorIds.includes(destination.taxonomyId) : n.parentId === null);
  const crumbs = current ? [...current.ancestorIds.map((id) => index.get(id)).filter((n): n is TaxonomyTreeNode => !!n), current] : [];
  const searching = query.trim().length > 0;
  const filtered = searching ? searchTaxonomyTree(scoped, query) : scoped.filter((n) => n.parentId === parent);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageNo = Math.min(page, pageCount - 1);
  const shown = filtered.slice(pageNo * PAGE_SIZE, (pageNo + 1) * PAGE_SIZE);
  const back = destination ? `/catalog?cat=${encodeURIComponent(destination.id)}` : "/catalog";
  function browse(id: number | null) { setParent(id); setQuery(""); setPage(0); }
  function refresh() {
    start(async () => {
      const result = await reloadEtsyCatalogTreeAction();
      if (!result.ok) { toast.error(result.error); return; }
      setNodes(result.data); browse(root);
    });
  }
  function href(id: string) { return destination ? `/catalog?cat=${encodeURIComponent(destination.id)}&sub=${encodeURIComponent(id)}` : `/catalog?cat=${encodeURIComponent(id)}`; }
  function add(id: number) {
    setAdding(id);
    start(async () => {
      try {
        const result = await importEtsyCatalogCategoryAction(id, destination?.id);
        if (!result.ok) { toast.error(result.error); return; }
        toast.success(t("ctlg.etsyTree.added", { name: result.data.name }));
        router.push(href(result.data.id));
        router.refresh();
      } catch { toast.error(t("ctlg.etsyTree.importFailed")); }
      finally { setAdding(null); }
    });
  }
  function categoryAction(node: TaxonomyTreeNode) {
    const local = linked.get(node.id);
    return local ? <Link href={href(local.id)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("ctlg.etsyTree.openCatalog")} <ArrowRight /></Link>
      : <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => add(node.id)}><Plus /> {adding === node.id ? t("ctlg.etsyTree.adding") : t("ctlg.etsyTree.add")}</Button>;
  }
  return <div className="space-y-5" data-testid="etsy-catalog-tree">
    <Link href={back} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> {destination?.name ?? t("ctlg.title")}</Link>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-semibold tracking-tight">{destination ? t("ctlg.etsySelect.subTitle", { name: destination.name }) : t("ctlg.etsySelect.mainTitle")}</h1><p className="text-sm text-muted-foreground">{t("ctlg.etsySelect.hint")}</p></div>
      <Button type="button" variant="outline" disabled={pending} onClick={refresh}><RefreshCw className={cn(pending && adding === null && "animate-spin")} /> {t("ctlg.etsyTree.refresh")}</Button>
    </div>
    {nodes.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("ctlg.etsyTree.failed")}</p> : <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80"><Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-8" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder={t("ctlg.etsyTree.search")} aria-label={t("ctlg.etsyTree.search")} /></div>
        <Badge variant="secondary">{t("ctlg.etsyTree.total", { count: scoped.length })}</Badge>
      </div>
      {!searching && destination && <nav className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="font-medium hover:underline" onClick={() => browse(root)}>{destination.name}</button>
        {crumbs.filter((n) => n.id !== root).map((node) => <span key={node.id} className="flex items-center gap-2"><span>/</span><button type="button" className="hover:underline" onClick={() => browse(node.id)}>{node.name}</button></span>)}
      </nav>}
      {!searching && current && current.id !== root && <div className="flex flex-wrap items-center justify-between rounded-xl border bg-muted/40 p-4"><div><h2 className="font-semibold">{current.name}</h2><p className="text-xs text-muted-foreground">{current.path} · #{current.id}</p></div>{categoryAction(current)}</div>}
      {shown.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">{searching ? t("ctlg.etsyTree.noMatch") : t("ctlg.etsyTree.noChildren")}</p>
      : <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{shown.map((node) => <li key={node.id} className="flex min-h-36 flex-col gap-3 rounded-xl border bg-card p-4" data-testid={`etsy-category-${node.id}`}>
        <button type="button" onClick={() => destination ? browse(node.id) : add(node.id)} disabled={pending} className="group flex items-start gap-2 text-left hover:text-primary"><FolderTree className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 break-words font-semibold">{node.name}</span><ArrowRight className="mt-0.5 size-4" /></button>
        <p className="flex-1 text-xs text-muted-foreground">{node.path}</p>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{t("ctlg.etsyTree.children", { count: childCounts.get(node.id) ?? 0 })} · #{node.id}</span>{categoryAction(node)}</div>
      </li>)}</ul>}
      {pageCount > 1 && <div className="flex items-center justify-center gap-3"><Button variant="outline" size="sm" disabled={pageNo === 0} onClick={() => setPage(pageNo - 1)}><ArrowLeft /></Button><span>{pageNo + 1} / {pageCount}</span><Button variant="outline" size="sm" disabled={pageNo + 1 >= pageCount} onClick={() => setPage(pageNo + 1)}><ArrowRight /></Button></div>}
    </>}
  </div>;
}
