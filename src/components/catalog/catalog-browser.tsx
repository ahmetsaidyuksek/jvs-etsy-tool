"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, ChevronRight, FolderPlus, Package, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import {
  createBrandAction,
  createCategoryAction,
  deleteBrandAction,
  deleteCategoryAction,
  renameBrandAction,
  renameCategoryAction,
} from "@/app/(dashboard)/katalog/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ModelDialog } from "./model-dialog";

export type CategoryItem = { id: string; name: string; brands: number; models: number };
export type ModelRowView = CatalogStyle & { colorCount: number };
export type BrandView = { id: string; name: string; models: ModelRowView[] };
export type SelectedCategory = { id: string; name: string; brands: BrandView[] } | null;

/** Satir ici ad duzenleyici */
function InlineName({ value, onSave, onCancel, busy }: { value: string; onSave: (v: string) => void; onCancel: () => void; busy: boolean }) {
  const t = useT();
  const [v, setV] = useState(value);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <Input className="h-7" value={v} autoFocus maxLength={80} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => (e.key === "Enter" ? onSave(v) : e.key === "Escape" && onCancel())} />
      <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.save")} disabled={busy || !v.trim()} onClick={() => onSave(v)}>
        <Check />
      </Button>
      <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.cancel")} onClick={onCancel}>
        <X />
      </Button>
    </span>
  );
}

/**
 * Katalog: solda ana turler (ekle, yeniden adlandir, sil), sagda secili turun markalari (sekme gibi) ve model tablosu.
 * Model satirina tiklayinca model sayfasi (renkler) acilir.
 */
export function CatalogBrowser({ categories, selected }: { categories: CategoryItem[]; selected: SelectedCategory }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [catName, setCatName] = useState("");
  const [addingCat, setAddingCat] = useState(categories.length === 0);
  const [renamingCat, setRenamingCat] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [addingBrand, setAddingBrand] = useState(false);
  const [renamingBrand, setRenamingBrand] = useState<string | null>(null);
  const [brandId, setBrandId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [addTo, setAddTo] = useState<{ id: string; name: string } | null>(null);

  const brands = useMemo(() => selected?.brands ?? [], [selected]);
  const activeBrand = brands.find((b) => b.id === brandId) ?? null;
  const query = q.trim().toLocaleLowerCase("tr");
  const rows = useMemo(() => {
    const list = (activeBrand ? [activeBrand] : brands).flatMap((b) => b.models.map((m) => ({ m, brand: b })));
    return query ? list.filter(({ m }) => `${m.brand} ${m.style} ${m.name} ${m.kind} ${m.audience} ${m.sizes.join(" ")}`.toLocaleLowerCase("tr").includes(query)) : list;
  }, [brands, activeBrand, query]);

  function act<T>(p: Promise<{ ok: true; data: T } | { ok: false; error: string }>, ok?: string, after?: (d: T) => void) {
    start(async () => {
      const r = await p;
      if (!r.ok) return void toast.error(r.error);
      if (ok) toast.success(ok);
      after?.(r.data);
      router.refresh();
    });
  }

  const addCategory = () =>
    catName.trim() &&
    act(createCategoryAction(catName), t("ctlg.cats.added", { name: catName.trim() }), (id) => {
      setCatName("");
      setAddingCat(false);
      router.push(`/katalog?cat=${encodeURIComponent(id)}`);
    });
  const removeCategory = () => {
    if (!selected) return;
    const models = brands.reduce((a, b) => a + b.models.length, 0);
    if (!window.confirm(t("ctlg.cats.confirmDelete", { name: selected.name, brands: brands.length, models }))) return;
    act(deleteCategoryAction(selected.id), t("ctlg.cats.deleted", { name: selected.name }), () => router.push("/katalog"));
  };
  const addBrand = () =>
    selected &&
    brandName.trim() &&
    act(createBrandAction(selected.id, brandName), t("ctlg.brands.added", { name: brandName.trim() }), (id) => {
      setBrandName("");
      setAddingBrand(false);
      setBrandId(id);
    });
  const removeBrand = (b: BrandView) => {
    if (!window.confirm(t("ctlg.brands.confirmDelete", { name: b.name, models: b.models.length }))) return;
    act(deleteBrandAction(b.id), t("ctlg.brands.deleted", { name: b.name }), () => setBrandId(null));
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]" data-testid="catalog-browser">
      {/* Ana turler */}
      <aside className="space-y-2 lg:sticky lg:top-20 lg:self-start">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("ctlg.cats.heading")}</h2>
          <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.cats.add")} onClick={() => setAddingCat((v) => !v)} data-testid="catalog-add-category-toggle">
            <Plus />
          </Button>
        </div>
        {addingCat && (
          <div className="flex gap-1" data-testid="catalog-add-category">
            <Input className="h-8" value={catName} autoFocus maxLength={80} placeholder={t("ctlg.cats.newPlaceholder")} onChange={(e) => setCatName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCategory())} />
            <Button size="sm" disabled={pending || !catName.trim()} onClick={addCategory} data-testid="catalog-add-category-run">
              <FolderPlus />
            </Button>
          </div>
        )}
        {categories.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("ctlg.cats.empty")}</p>
        ) : (
          <nav className="flex flex-col gap-0.5" aria-label={t("ctlg.cats.heading")}>
            {categories.map((c) => {
              const active = selected?.id === c.id;
              return (
                <Link
                  key={c.id}
                  href={`/katalog?cat=${encodeURIComponent(c.id)}`}
                  aria-current={active ? "page" : undefined}
                  className={cn("group flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors", active ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted")}
                  data-testid={`catalog-category-${c.name}`}
                >
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{c.models}</span>
                  <ChevronRight className={cn("size-3.5 text-muted-foreground", !active && "opacity-0 group-hover:opacity-100")} />
                </Link>
              );
            })}
          </nav>
        )}
      </aside>

      {/* Secili tur */}
      <section className="min-w-0 space-y-4">
        {!selected ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-12 text-center">
            <Package className="size-8 text-muted-foreground" />
            <p className="font-medium">{t("ctlg.pickType")}</p>
            <p className="max-w-md text-sm text-muted-foreground">{t("ctlg.cats.empty")}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
              {renamingCat ? (
                <InlineName value={selected.name} busy={pending} onCancel={() => setRenamingCat(false)} onSave={(v) => act(renameCategoryAction(selected.id, v), undefined, () => setRenamingCat(false))} />
              ) : (
                <>
                  <h2 className="text-lg font-semibold tracking-tight">{selected.name}</h2>
                  <span className="text-sm text-muted-foreground">
                    {t("ctlg.cats.counts", { brands: brands.length, models: brands.reduce((a, b) => a + b.models.length, 0) })}
                  </span>
                  <div className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setRenamingCat(true)}>
                      <Pencil /> {t("ctlg.rename")}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={removeCategory}>
                      <Trash2 /> {t("ctlg.delete")}
                    </Button>
                  </div>
                </>
              )}
            </div>

            {/* Markalar: sekme gibi */}
            <div className="flex flex-wrap items-center gap-1.5 border-b pb-2" role="tablist" data-testid="catalog-brands">
              <button
                type="button"
                role="tab"
                aria-selected={!activeBrand}
                onClick={() => setBrandId(null)}
                className={cn("rounded-md px-3 py-1.5 text-sm font-medium", !activeBrand ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}
              >
                {t("ctlg.allBrands")} <span className="text-xs tabular-nums text-muted-foreground">{brands.reduce((a, b) => a + b.models.length, 0)}</span>
              </button>
              {brands.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  role="tab"
                  aria-selected={activeBrand?.id === b.id}
                  onClick={() => setBrandId(b.id)}
                  className={cn("rounded-md px-3 py-1.5 text-sm font-medium", activeBrand?.id === b.id ? "bg-muted" : "text-muted-foreground hover:bg-muted/60")}
                  data-testid={`brand-tab-${b.name}`}
                >
                  {b.name} <span className="text-xs tabular-nums text-muted-foreground">{b.models.length}</span>
                </button>
              ))}
              {addingBrand ? (
                <span className="flex items-center gap-1" data-testid="catalog-add-brand">
                  <Input className="h-8 w-56" value={brandName} autoFocus maxLength={80} placeholder={t("ctlg.brands.newPlaceholder")} onChange={(e) => setBrandName(e.target.value)} onKeyDown={(e) => (e.key === "Enter" ? (e.preventDefault(), addBrand()) : e.key === "Escape" && setAddingBrand(false))} />
                  <Button size="sm" disabled={pending || !brandName.trim()} onClick={addBrand} data-testid="catalog-add-brand-run">
                    <Tag /> {t("ctlg.brands.add")}
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setAddingBrand(true)} data-testid="catalog-add-brand-toggle">
                  <Plus /> {t("ctlg.brands.add")}
                </Button>
              )}
            </div>

            {brands.length === 0 ? (
              <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("ctlg.brands.empty")}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {activeBrand &&
                    (renamingBrand === activeBrand.id ? (
                      <InlineName value={activeBrand.name} busy={pending} onCancel={() => setRenamingBrand(null)} onSave={(v) => act(renameBrandAction(activeBrand.id, v), undefined, () => setRenamingBrand(null))} />
                    ) : (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setRenamingBrand(activeBrand.id)}>
                          <Pencil /> {t("ctlg.brands.renameShort")}
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => removeBrand(activeBrand)}>
                          <Trash2 /> {t("ctlg.brands.deleteShort")}
                        </Button>
                      </>
                    ))}
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input className="h-8 w-60 pl-8" value={q} placeholder={t("ctlg.filters.search")} aria-label={t("ctlg.filters.search")} onChange={(e) => setQ(e.target.value)} />
                  </div>
                  <Button
                    size="sm"
                    className="ml-auto"
                    onClick={() => {
                      const b = activeBrand ?? (brands.length === 1 ? brands[0] : null);
                      if (b) setAddTo({ id: b.id, name: b.name });
                      else toast.info(t("ctlg.model.pickBrand"));
                    }}
                    data-testid="catalog-add-model"
                  >
                    <Plus /> {t("ctlg.model.add")}
                  </Button>
                </div>

                {rows.length === 0 ? (
                  <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{t("ctlg.model.empty")}</p>
                ) : (
                  <div className="overflow-hidden rounded-xl border bg-card">
                    <Table data-testid="catalog-models">
                      <TableHeader>
                        <TableRow>
                          {!activeBrand && <TableHead>{t("ctlg.filters.brand")}</TableHead>}
                          <TableHead>{t("ctlg.model.code")}</TableHead>
                          <TableHead>{t("ctlg.model.name")}</TableHead>
                          <TableHead>{t("ctlg.model.kind")}</TableHead>
                          <TableHead>{t("ctlg.model.audience")}</TableHead>
                          <TableHead>{t("brand.sizesLabel")}</TableHead>
                          <TableHead className="text-right">{t("brand.colors.title")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map(({ m, brand }) => (
                          <TableRow key={m.key} className="cursor-pointer" onClick={() => router.push(`/katalog?style=${encodeURIComponent(m.key)}`)} data-testid={`model-row-${m.key}`}>
                            {!activeBrand && <TableCell className="text-muted-foreground">{brand.name}</TableCell>}
                            <TableCell className="font-mono text-sm">{m.style || "—"}</TableCell>
                            <TableCell className="font-medium">
                              <Link href={`/katalog?style=${encodeURIComponent(m.key)}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                                {m.name}
                              </Link>
                            </TableCell>
                            <TableCell>{m.kind ? <Badge variant="outline">{m.kind}</Badge> : <span className="text-muted-foreground">—</span>}</TableCell>
                            <TableCell>{m.audience || <span className="text-muted-foreground">—</span>}</TableCell>
                            <TableCell className="max-w-56 truncate text-xs text-muted-foreground">{m.sizes.join(", ") || "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">{m.colorCount || <span className="text-muted-foreground">0</span>}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>

      {addTo && <ModelDialog key={addTo.id} mode={{ kind: "create", brandId: addTo.id, brandName: addTo.name }} open onOpenChange={(o) => !o && setAddTo(null)} />}
    </div>
  );
}
