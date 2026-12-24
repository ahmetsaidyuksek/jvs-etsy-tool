"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";

import { Layers } from "lucide-react";
import { setScopeAction } from "@/app/(dashboard)/scope-actions";
import { SingleSelect } from "@/components/profiles/multi-select";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import type { Scope, ScopeTree } from "@/lib/scope/service";

/** Calisma kapsami: Tur + Marka. Secim tum kapsamli sayfalarda (Profiller, Renkler, Mockup sablonlari) gecerlidir. */
export function ScopeBar({ scope, tree }: { scope: Scope; tree: ScopeTree }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const cat = tree.find((c) => c.id === scope.categoryId);
  const set = (categoryId: string, brandId: string) =>
    start(async () => {
      await setScopeAction(categoryId, brandId);
      router.refresh();
    });
  if (tree.length === 0) return null;
  return (
    <div className="flex flex-wrap items-end gap-3" data-testid="scope-bar" title={t("scope.hint")}>
      <Layers className="mb-2 size-4 text-muted-foreground" />
      <div className="space-y-1">
        <Label htmlFor="scope-cat" className="text-xs">
          {t("scope.category")}
        </Label>
        <SingleSelect id="scope-cat" className="w-48" value={scope.categoryId} onChange={(v) => set(v, "")} options={tree.map((c) => ({ value: c.id, label: c.name }))} clearLabel={t("scope.all")} placeholder={t("scope.all")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="scope-brand" className="text-xs">
          {t("scope.brand")}
        </Label>
        <SingleSelect id="scope-brand" className="w-48" value={scope.brandId} onChange={(v) => set(scope.categoryId, v)} options={(cat?.brands ?? []).map((b) => ({ value: b.id, label: b.name }))} clearLabel={t("scope.allBrands")} placeholder={cat ? t("scope.allBrands") : "—"} />
      </div>
      {pending && <p className="mb-1.5 text-xs text-muted-foreground">{t("scope.loading")}</p>}
    </div>
  );
}
