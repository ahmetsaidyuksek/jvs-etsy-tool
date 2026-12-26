"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Check, Folder, FolderPlus, Plus, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { importEtsyCatalogPathAction, reloadEtsyCatalogTreeAction } from "@/app/(dashboard)/catalog/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { searchTaxonomyTree, type TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type LocalCategory = { id: string; name: string; taxonomyId: number | null };
export type PickerDestination = { id: string; name: string; taxonomyId: number };
type PickerProps = {
  initialNodes: TaxonomyTreeNode[];
  existing: LocalCategory[];
  destination: PickerDestination | null;
  scopeId?: number;
  onDone?: () => void;
};
const PAGE_SIZE = 48;

/** Browse any depth or search a full path, then confirm one selection. */
export function EtsyCategoryPicker({ initialNodes, existing, destination, scopeId, onDone }: PickerProps) {
  const t = useT();
  const router = useRouter();
  const [nodes, setNodes] = useState(initialNodes);
  const root = scopeId ?? destination?.taxonomyId ?? null;
  const [parent, setParent] = useState<number | null>(root);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const index = useMemo(() => new Map(nodes.map(n => [n.id,n])), [nodes]);
  const childCounts = useMemo(() => {
    const counts = new Map<number,number>();
    for (const n of nodes) if (n.parentId !== null) counts.set(n.parentId,(counts.get(n.parentId) ?? 0)+1);
    return counts;
  }, [nodes]);
  const linked = useMemo(() => new Set(existing.map(n => n.taxonomyId)), [existing]);
  const current = parent === null ? null : index.get(parent);
  const scoped = nodes.filter(n => root === null || n.ancestorIds.includes(root));
  const crumbs = current ? [...current.ancestorIds.map(id => index.get(id)).filter((n): n is TaxonomyTreeNode => !!n), current] : [];
  const searching = query.trim().length > 0;
  const filtered = searching ? searchTaxonomyTree(scoped,query) : scoped.filter(n => n.parentId === parent);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageNo = Math.min(page,pageCount-1);
  const shown = filtered.slice(pageNo*PAGE_SIZE,(pageNo+1)*PAGE_SIZE);
  const canSelect = !!current && current.id !== root;
  function browse(id: number | null) { setParent(id); setQuery(""); setPage(0); }
  function refresh() {
    start(async () => {
      const result = await reloadEtsyCatalogTreeAction();
      if (!result.ok) { toast.error(result.error); return; }
      setNodes(result.data); browse(root);
    });
  }
  function add() {
    if (pending || !canSelect || !current) return;
    setAdding(true);
    start(async () => {
      try {
        const result = await importEtsyCatalogPathAction(current.id, destination?.id, root ?? undefined);
        if (!result.ok) { toast.error(result.error); return; }
        toast.success(t("ctlg.etsyTree.added", { name: result.data.name }));
        const href = `/catalog?cat=${encodeURIComponent(result.data.categoryId)}` + (result.data.subcategoryId ? `&sub=${encodeURIComponent(result.data.subcategoryId)}` : "");
        onDone?.();
        router.push(href); router.refresh();
      } catch { toast.error(t("ctlg.etsyTree.importFailed")); }
      finally { setAdding(false); }
    });
  }
  return <div className="space-y-3" data-testid="etsy-catalog-tree">
    <div className="flex items-center gap-2">
      <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={query} onChange={e => {setQuery(e.target.value);setPage(0);}} placeholder={t("ctlg.etsyTree.search")} aria-label={t("ctlg.etsyTree.search")} /></div>
      <Button variant="ghost" size="icon" disabled={pending} onClick={refresh} title={t("ctlg.etsyTree.refresh")} aria-label={t("ctlg.etsyTree.refresh")}><RefreshCw className={cn(pending && !adding && "animate-spin")} /></Button>
    </div>
    <nav aria-label={t("header.breadcrumb")} className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <button type="button" className="font-medium hover:underline" onClick={() => browse(root)}>{destination?.name ?? t("ctlg.title")}</button>
      {crumbs.filter(n => root === null || n.ancestorIds.includes(root)).map(node => <span key={node.id} className="flex items-center gap-1"><ChevronRight className="size-3" /><button type="button" className="hover:underline" onClick={() => browse(node.id)}>{node.name}</button></span>)}
    </nav>
    <div className="min-h-36 max-h-[44vh] overflow-y-auto rounded-xl border divide-y">
      {nodes.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">{t("ctlg.etsyTree.failed")}</p>
      : shown.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">{searching ? t("ctlg.etsyTree.noMatch") : t("ctlg.etsyTree.noChildren")}</p>
      : shown.map(node => <button data-ux-card="" key={node.id} type="button" disabled={pending} onClick={() => browse(node.id)} className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60" data-testid={`etsy-category-${node.id}`}>
        <span className="rounded-lg bg-muted p-2"><Folder className="size-4 text-muted-foreground" /></span>
        <span className="min-w-0 flex-1"><span className="block font-medium">{node.name}</span><span className="block text-xs text-muted-foreground">{searching ? node.path : t("ctlg.etsyTree.children", {count: childCounts.get(node.id) ?? 0})}</span></span>
        {linked.has(node.id) && <Check className="size-4 text-primary" aria-label={t("ctlg.etsyTree.openCatalog")} />}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>)}
    </div>
    {pageCount > 1 && <div className="flex items-center justify-center gap-2 text-sm"><Button variant="outline" size="sm" disabled={pageNo===0} onClick={() => setPage(pageNo-1)}><ArrowLeft /></Button><span>{pageNo+1} / {pageCount}</span><Button variant="outline" size="sm" disabled={pageNo+1>=pageCount} onClick={() => setPage(pageNo+1)}><ChevronRight /></Button></div>}
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/30 p-3">
      <div className="min-w-0 flex-1"><p className="text-xs font-medium text-muted-foreground">{t("ctlg.explorer.selection")}</p><p className="break-words text-sm font-medium">{canSelect ? current.path : t("ctlg.explorer.choosePath")}</p></div>
      <Button busy={pending} disabled={!canSelect || pending || searching} onClick={add}><Plus />{adding ? t("ctlg.etsyTree.adding") : current && linked.has(current.id) ? t("ctlg.etsyTree.openCatalog") : t("ctlg.explorer.addPath")}</Button>
    </div>
  </div>;
}

export function CategoryPickerCard(props: Omit<PickerProps,"onDone">) {
  const [open,setOpen] = useState(false);
  const t = useT();
  const Wrapper=props.destination?"div":"li";
  return <Wrapper>
    <button type="button" className={props.destination?"inline-flex h-8 items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted":"group flex h-full min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-muted-foreground/30 bg-muted/10 p-4 text-center text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/50 hover:text-foreground"} onClick={() => setOpen(true)} data-testid={props.destination ? "catalog-add-subcategory" : "catalog-add-category"}>
      {props.destination?<FolderPlus className="size-4"/>:<span className="rounded-lg bg-muted p-2 group-hover:bg-background"><FolderPlus className="size-5" /></span>}
      <span className="text-sm font-medium">{t("ctlg.explorer.addCategory")}</span>
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t("ctlg.explorer.addCategory")}</DialogTitle><DialogDescription>{t("ctlg.explorer.pickerHint")}</DialogDescription></DialogHeader>
        {open && <EtsyCategoryPicker {...props} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  </Wrapper>;
}

/** Legacy direct link remains available, using the same picker. */
export function EtsyCatalogTree(props: PickerProps) {
  const t = useT();
  const back = props.destination ? `/catalog?cat=${encodeURIComponent(props.destination.id)}` : "/catalog";
  return <div className="mx-auto max-w-2xl space-y-4">
    <Link href={back} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("ctlg.title")}</Link>
    <h1 className="text-xl font-semibold">{t("ctlg.explorer.addCategory")}</h1>
    <p className="text-sm text-muted-foreground">{t("ctlg.explorer.pickerHint")}</p>
    <EtsyCategoryPicker {...props} />
  </div>;
}
