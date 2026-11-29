"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, FolderPlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { createCategoryAction, deleteCategoryAction, renameCategoryAction } from "@/app/(dashboard)/katalog/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORY_SUGGESTIONS } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";

export type CategoryCardView = { id: string; name: string; brands: number; models: number; brandNames: string[] };

/** Katalog ilk ekrani: ana turler (kartlar) + ana tur ekleme. Karta tiklayinca markalar acilir. */
export function CategoryGrid({ categories }: { categories: CategoryCardView[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const taken = new Set(categories.map((c) => c.name.toLocaleLowerCase("tr")));
  const suggestions = CATEGORY_SUGGESTIONS.filter((s) => !taken.has(s.toLocaleLowerCase("tr")));

  function add(n: string) {
    if (!n.trim()) return;
    start(async () => {
      const r = await createCategoryAction(n);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.cats.added", { name: n.trim() }));
      setName("");
      router.refresh();
    });
  }
  function rename(id: string) {
    start(async () => {
      const r = await renameCategoryAction(id, editName);
      if (!r.ok) return void toast.error(r.error);
      setEditing(null);
      router.refresh();
    });
  }
  function remove(c: CategoryCardView) {
    if (!window.confirm(t("ctlg.cats.confirmDelete", { name: c.name, brands: c.brands, models: c.models }))) return;
    start(async () => {
      const r = await deleteCategoryAction(c.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.cats.deleted", { name: c.name }));
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2 rounded-xl border bg-muted/30 p-3" data-testid="catalog-add-category">
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <label htmlFor="cat-name" className="text-sm font-medium">
              {t("ctlg.cats.newLabel")}
            </label>
            <Input id="cat-name" className="w-72" value={name} maxLength={80} placeholder={t("ctlg.cats.newPlaceholder")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add(name))} />
          </div>
          <Button type="button" onClick={() => add(name)} disabled={pending || !name.trim()} data-testid="catalog-add-category-run">
            <FolderPlus /> {t("ctlg.cats.add")}
          </Button>
        </div>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">{t("ctlg.cats.quick")}</span>
            {suggestions.map((s) => (
              <button key={s} type="button" disabled={pending} onClick={() => add(s)} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted">
                <Plus className="size-3" /> {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {categories.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{t("ctlg.cats.empty")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" data-testid="catalog-categories">
          {categories.map((c) => (
            <li key={c.id} className="group relative rounded-xl border bg-card transition-colors hover:bg-muted/40">
              {editing === c.id ? (
                <div className="flex items-center gap-1.5 p-4">
                  <Input value={editName} autoFocus maxLength={80} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => (e.key === "Enter" ? rename(c.id) : e.key === "Escape" && setEditing(null))} />
                  <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.save")} disabled={pending} onClick={() => rename(c.id)}>
                    <Check />
                  </Button>
                  <Button size="icon-xs" variant="outline" aria-label={t("mlib.colors.cancel")} onClick={() => setEditing(null)}>
                    <X />
                  </Button>
                </div>
              ) : (
                <>
                  <Link href={`/katalog?cat=${encodeURIComponent(c.id)}`} className="block space-y-2 p-4 focus-visible:outline-2" data-testid={`catalog-category-${c.name}`}>
                    <p className="pr-14 text-lg font-semibold tracking-tight">{c.name}</p>
                    <p className="text-sm text-muted-foreground">{t("ctlg.cats.counts", { brands: c.brands, models: c.models })}</p>
                    {c.brandNames.length > 0 && <p className="line-clamp-1 text-xs text-muted-foreground">{c.brandNames.join(" · ")}</p>}
                  </Link>
                  <div className="absolute top-3 right-3 flex gap-1 opacity-60 group-hover:opacity-100">
                    <Button size="icon-xs" variant="ghost" aria-label={t("ctlg.cats.rename", { name: c.name })} onClick={() => (setEditing(c.id), setEditName(c.name))}>
                      <Pencil />
                    </Button>
                    <Button size="icon-xs" variant="ghost" className="text-destructive" aria-label={t("ctlg.cats.delete", { name: c.name })} disabled={pending} onClick={() => remove(c)}>
                      <Trash2 />
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
