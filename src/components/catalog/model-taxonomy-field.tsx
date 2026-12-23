"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Search, Tags, X } from "lucide-react";
import { toast } from "sonner";
import { loadModelTaxonomyTreeAction, reloadEtsyCatalogTreeAction, setModelTaxonomyAction } from "@/app/(dashboard)/katalog/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { taxonomyModelChoices, searchTaxonomyTree, type TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";
import { useT } from "@/lib/i18n/client";

// Reuse the full seller taxonomy across model pages and dialogs; never cache a failure.
let cache: { at: number; nodes: TaxonomyTreeNode[] } | null = null;
let loading: Promise<TaxonomyTreeNode[]> | null = null;
function loadTree(refresh = false): Promise<TaxonomyTreeNode[]> {
  if (!refresh && cache && Date.now() - cache.at < 3_600_000) return Promise.resolve(cache.nodes);
  if (loading) return loading;
  loading = (refresh ? reloadEtsyCatalogTreeAction() : loadModelTaxonomyTreeAction())
    .then((result) => {
      if (!result.ok || !result.data.length) return [];
      cache = { at: Date.now(), nodes: result.data };
      return result.data;
    })
    .catch(() => [])
    .finally(() => { loading = null; });
  return loading;
}

const SELECT = "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** Etsy expects one taxonomy ID: the deepest selected category. The root is reconstructed
 * from the seller taxonomy rather than stored separately, so the two fields cannot disagree. */
export function ModelTaxonomyField({ value, fallback, onChange, disabled = false }: {
  value: number | null;
  fallback: number | null;
  onChange: (id: number | null) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const id = useId();
  const [nodes, setNodes] = useState<TaxonomyTreeNode[] | null>(() => cache?.nodes ?? null);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const effective = value ?? fallback;
  useEffect(() => {
    let active = true;
    void loadTree().then((list) => { if (active) setNodes(list); });
    return () => { active = false; };
  }, []);
  const choices = useMemo(() => taxonomyModelChoices(nodes ?? [], effective), [nodes, effective]);
  const visibleChildren = useMemo(() => {
    const matched = searchTaxonomyTree(choices.descendants, query);
    const current = choices.selected;
    // Keep a saved selection visible even when filtering the dropdown.
    return current && current.id !== choices.root?.id && !matched.some((n) => n.id === current.id) ? [current, ...matched] : matched;
  }, [choices, query]);

  async function refresh() {
    setRefreshing(true);
    try {
      const list = await loadTree(true);
      if (list.length > 0 || !nodes?.length) setNodes(list);
      if (list.length === 0) toast.error(t("ctlg.etsyTree.failed"));
    } finally {
      setRefreshing(false);
    }
  }

  function pick(next: string) {
    if (!next) return;
    setQuery("");
    onChange(Number(next));
  }

  return (
    <div className="space-y-3" data-testid="model-taxonomy-fields">
      <p className="text-xs text-muted-foreground">{t("ctlg.modelTaxonomy.hint")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${id}-category`}>{t("ctlg.modelTaxonomy.category")}</Label>
          <select id={`${id}-category`} data-testid="model-etsy-category" className={SELECT} disabled={disabled || refreshing || !nodes?.length} value={choices.root?.id.toString() ?? ""} onChange={(e) => pick(e.target.value)}>
            <option value="" disabled>{t("ctlg.modelTaxonomy.pickCategory")}</option>
            {choices.roots.map((root) => <option key={root.id} value={root.id}>{root.name} (#{root.id})</option>)}
          </select>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${id}-subcategory`}>{t("ctlg.modelTaxonomy.subcategory")}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" aria-label={t("ctlg.modelTaxonomy.search")} placeholder={t("ctlg.modelTaxonomy.search")} value={query} disabled={disabled || refreshing || choices.descendants.length === 0} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select id={`${id}-subcategory`} data-testid="model-etsy-subcategory" className={SELECT} disabled={disabled || refreshing || !choices.root || choices.descendants.length === 0} value={choices.selected && choices.selected.id !== choices.root?.id ? String(choices.selected.id) : ""} onChange={(e) => { setQuery(""); onChange(e.target.value ? Number(e.target.value) : choices.root?.id ?? null); }}>
            <option value="">{choices.root && choices.descendants.length === 0 ? t("ctlg.modelTaxonomy.noSubcategories") : t("ctlg.modelTaxonomy.categoryOnly")}</option>
            {visibleChildren.map((node) => <option key={node.id} value={node.id}>{node.path.slice((choices.root?.path.length ?? 0) + 3)} (#{node.id})</option>)}
          </select>
          {query.trim() && visibleChildren.length === 0 && <p className="text-xs text-muted-foreground">{t("ctlg.etsyTree.noMatch")}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Tags className="size-4 shrink-0 text-muted-foreground" />
        {effective ? (
          <span className="min-w-0 break-words">{choices.selected?.path ?? `#${effective}`} {choices.selected && `(#${effective})`}</span>
        ) : <span className="text-muted-foreground">{t("ctlg.tax.none")}</span>}
        {value === null && fallback !== null && <span className="text-muted-foreground">({t("ctlg.tax.fromType")})</span>}
        {value !== null && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => { setQuery(""); onChange(null); }}><X /> {fallback !== null ? t("ctlg.tax.useDefault") : t("ctlg.tax.clear")}</Button>}
        <Button type="button" size="sm" variant="ghost" disabled={disabled || refreshing || nodes === null} onClick={() => void refresh()}><RefreshCw className={refreshing ? "animate-spin" : undefined} /> {t("ctlg.etsyTree.refresh")}</Button>
      </div>
      {nodes === null || refreshing ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t("ctlg.tax.loading")}</p> : nodes.length === 0 ? <p className="text-xs text-amber-700 dark:text-amber-400">{t("ctlg.etsyTree.failed")}</p> : effective !== null && !choices.selected ? <p className="text-xs text-amber-700 dark:text-amber-400">{t("ctlg.modelTaxonomy.unknown", { id: effective })}</p> : null}
    </div>
  );
}

/** On a model detail page, save the final pair together instead of persisting an intermediate root. */
export function ModelTaxonomyEditor({ modelId, value, fallback }: { modelId: string; value: number | null; fallback: number | null }) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  const [pending, start] = useTransition();
  function save() {
    start(async () => {
      try {
        const result = await setModelTaxonomyAction(modelId, draft);
        if (!result.ok) { toast.error(result.error); return; }
        setSaved(draft);
        toast.success(t("ctlg.modelTaxonomy.saved"));
        router.refresh();
      } catch {
        toast.error(t("brand.actions.failed"));
      }
    });
  }
  return (
    <div className="max-w-4xl space-y-3 rounded-lg border p-3" data-testid="model-taxonomy">
      <p className="text-sm font-medium">{t("ctlg.tax.title")}</p>
      <ModelTaxonomyField value={draft} fallback={fallback} onChange={setDraft} disabled={pending} />
      <div className="flex gap-2">
        <Button type="button" data-testid="model-taxonomy-save" disabled={pending || draft === saved} onClick={save}>{t("ctlg.modelTaxonomy.save")}</Button>
        {draft !== saved && <Button type="button" variant="ghost" disabled={pending} onClick={() => setDraft(saved)}>{t("mlib.colors.cancel")}</Button>}
      </div>
    </div>
  );
}
