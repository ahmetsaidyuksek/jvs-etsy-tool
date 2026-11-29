"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import { createBrandAction, deleteBrandAction, renameBrandAction } from "@/app/(dashboard)/katalog/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ModelDialog } from "./model-dialog";

export type ModelCardView = CatalogStyle & { colorCount: number };
export type BrandView = { id: string; name: string; models: ModelCardView[] };

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
    >
      {children}
    </button>
  );
}

/** Ana turun ici: markalar ve modelleri; marka ve model ekleme, suzgec (marka, tur, kime) ve arama. */
export function CategoryView({ category }: { category: { id: string; name: string; brands: BrandView[] } }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [brandName, setBrandName] = useState("");
  const [brand, setBrand] = useState<string | null>(null);
  const [kind, setKind] = useState<string | null>(null);
  const [aud, setAud] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [addTo, setAddTo] = useState<{ id: string; name: string } | null>(null);

  const all = category.brands.flatMap((b) => b.models);
  const kinds = useMemo(() => [...new Set(all.map((m) => m.kind).filter(Boolean))], [all]);
  const auds = useMemo(() => [...new Set(all.map((m) => m.audience).filter(Boolean))], [all]);
  const query = q.trim().toLocaleLowerCase("tr");
  const match = (m: ModelCardView) =>
    (!kind || m.kind === kind) && (!aud || m.audience === aud) && (!query || `${m.style} ${m.name} ${m.kind} ${m.audience}`.toLocaleLowerCase("tr").includes(query));
  const brands = category.brands.filter((b) => !brand || b.id === brand);
  const filtering = Boolean(kind || aud || query);

  function addBrand() {
    if (!brandName.trim()) return;
    start(async () => {
      const r = await createBrandAction(category.id, brandName);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.brands.added", { name: brandName.trim() }));
      setBrandName("");
      router.refresh();
    });
  }
  function rename(id: string) {
    start(async () => {
      const r = await renameBrandAction(id, editName);
      if (!r.ok) return void toast.error(r.error);
      setEditing(null);
      router.refresh();
    });
  }
  function remove(b: BrandView) {
    if (!window.confirm(t("ctlg.brands.confirmDelete", { name: b.name, models: b.models.length }))) return;
    start(async () => {
      const r = await deleteBrandAction(b.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.brands.deleted", { name: b.name }));
      router.refresh();
    });
  }

  return (
    <div className="space-y-5" data-testid="catalog-category-view">
      <div className="space-y-1">
        <Link href="/katalog" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2")}>
          <ArrowLeft className="size-4" /> {t("ctlg.backToTypes")}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">{category.name}</h1>
        <p className="text-sm text-muted-foreground">{t("ctlg.cats.counts", { brands: category.brands.length, models: all.length })}</p>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-muted/30 p-3" data-testid="catalog-add-brand">
        <div className="space-y-1.5">
          <label htmlFor="brand-name" className="text-sm font-medium">
            {t("ctlg.brands.newLabel")}
          </label>
          <Input id="brand-name" className="w-72" value={brandName} maxLength={80} placeholder={t("ctlg.brands.newPlaceholder")} onChange={(e) => setBrandName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addBrand())} />
        </div>
        <Button type="button" onClick={addBrand} disabled={pending || !brandName.trim()} data-testid="catalog-add-brand-run">
          <Tag /> {t("ctlg.brands.add")}
        </Button>
      </div>

      {category.brands.length > 0 && (
        <div className="space-y-2 rounded-xl border bg-card/50 p-3">
          {category.brands.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-16 text-xs text-muted-foreground">{t("ctlg.filters.brand")}</span>
              <Chip active={!brand} onClick={() => setBrand(null)}>
                {t("ctlg.filters.all")}
              </Chip>
              {category.brands.map((b) => (
                <Chip key={b.id} active={brand === b.id} onClick={() => setBrand(b.id)}>
                  {b.name}
                </Chip>
              ))}
            </div>
          )}
          {kinds.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-16 text-xs text-muted-foreground">{t("ctlg.filters.kind")}</span>
              <Chip active={!kind} onClick={() => setKind(null)}>
                {t("ctlg.filters.all")}
              </Chip>
              {kinds.map((k) => (
                <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
                  {k}
                </Chip>
              ))}
            </div>
          )}
          {auds.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-16 text-xs text-muted-foreground">{t("ctlg.filters.audience")}</span>
              <Chip active={!aud} onClick={() => setAud(null)}>
                {t("ctlg.filters.all")}
              </Chip>
              {auds.map((k) => (
                <Chip key={k} active={aud === k} onClick={() => setAud(k)}>
                  {k}
                </Chip>
              ))}
            </div>
          )}
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" value={q} placeholder={t("ctlg.filters.search")} aria-label={t("ctlg.filters.search")} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
      )}

      {category.brands.length === 0 && <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{t("ctlg.brands.empty")}</p>}

      {brands.map((b) => {
        const models = b.models.filter(match);
        if (filtering && models.length === 0) return null;
        return (
          <section key={b.id} className="space-y-3" data-testid={`brand-group-${b.name}`}>
            <div className="flex flex-wrap items-center gap-2">
              {editing === b.id ? (
                <>
                  <Input className="w-64" value={editName} autoFocus maxLength={80} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => (e.key === "Enter" ? rename(b.id) : e.key === "Escape" && setEditing(null))} />
                  <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.save")} disabled={pending} onClick={() => rename(b.id)}>
                    <Check />
                  </Button>
                  <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.cancel")} onClick={() => setEditing(null)}>
                    <X />
                  </Button>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-semibold tracking-tight">
                    {b.name} <span className="text-sm font-normal text-muted-foreground">({b.models.length})</span>
                  </h2>
                  <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.brands.rename", { name: b.name })} onClick={() => (setEditing(b.id), setEditName(b.name))}>
                    <Pencil />
                  </Button>
                  <Button size="icon-xs" variant="ghost" className="text-destructive" aria-label={t("ctlg.brands.delete", { name: b.name })} disabled={pending} onClick={() => remove(b)}>
                    <Trash2 />
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => setAddTo({ id: b.id, name: b.name })} data-testid={`add-model-${b.name}`}>
                <Plus /> {t("ctlg.model.add")}
              </Button>
            </div>
            {models.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("ctlg.model.empty")}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {models.map((m) => (
                  <Link key={m.key} href={`/katalog?style=${encodeURIComponent(m.key)}`} className="block rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:outline-2" data-testid={`model-card-${m.key}`}>
                    <p className="font-semibold">
                      {m.style ? `${m.style} · ` : ""}
                      {m.name}
                    </p>
                    {m.sizes.length > 0 && <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{m.sizes.join(", ")}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.kind && <Badge variant="outline">{m.kind}</Badge>}
                      {m.audience && <Badge variant="outline">{m.audience}</Badge>}
                      <Badge variant={m.colorCount ? "secondary" : "outline"} className={cn(!m.colorCount && "text-muted-foreground")}>
                        {m.colorCount ? t("brand.colorCount", { count: m.colorCount }) : t("ctlg.noColors")}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        );
      })}

      {addTo && <ModelDialog key={addTo.id} mode={{ kind: "create", brandId: addTo.id, brandName: addTo.name }} open onOpenChange={(o) => !o && setAddTo(null)} />}
    </div>
  );
}
