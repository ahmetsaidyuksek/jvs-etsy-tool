"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { deleteRuleAction, saveRuleAction, type StockActionResult } from "@/app/(dashboard)/satislar/stok/actions";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { previewRule } from "@/lib/stock/resolve";
import type { RuleView } from "@/lib/stock/queries";

export type RuleProfile = { id: string; name: string; sizes: string[]; colors: string[]; prefixes: string[] };
type ProductOption = { id: string; name: string };

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm text-foreground";

function ProfileRules({ profile, products, rules }: { profile: RuleProfile; products: ProductOption[]; rules: RuleView[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const mine = rules.filter((r) => r.profileId === profile.id);
  const [prefix, setPrefix] = useState("");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [testSize, setTestSize] = useState(profile.sizes[0] ?? "");
  const [testColor, setTestColor] = useState(profile.colors[0] ?? "");

  function run(fn: () => Promise<StockActionResult>, okKey: TranslationKey, after?: () => void) {
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        const key = `stock.errors.${res.error}` as TranslationKey;
        const msg = t(key);
        toast.error(msg === key ? t("stock.errors.generic") : msg);
        return;
      }
      toast.success(t(okKey));
      after?.();
      router.refresh();
    });
  }

  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? "?";
  const preview = testSize || testColor ? previewRule(mine, profile.id, testSize, testColor) : null;

  return (
    <Card data-testid={`rules-${profile.id}`}>
      <CardHeader className="flex-row flex-wrap items-center gap-3">
        <CardTitle className="text-base">{profile.name}</CardTitle>
        <span className="text-xs text-muted-foreground">
          {t("stock.mapping.sizesCount", { count: profile.sizes.length })} · {t("stock.mapping.colorsCount", { count: profile.colors.length })}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        {mine.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("stock.mapping.noRules")}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-40 font-medium">{r.sizePrefix || t("stock.mapping.anyPrefix")}</span>
                <span aria-hidden className="text-muted-foreground">
                  →
                </span>
                <select
                  className={selectClass}
                  value={r.productId}
                  disabled={pending}
                  aria-label={t("stock.mapping.product")}
                  onChange={(e) => run(() => saveRuleAction({ profileId: profile.id, sizePrefix: r.sizePrefix, productId: e.target.value }), "stock.mapping.saved")}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="ghost" size="sm" className="ml-auto text-destructive" disabled={pending} onClick={() => run(() => deleteRuleAction({ id: r.id }), "stock.mapping.deleted")}>
                  <Trash2 className="size-3.5" />
                  {t("stock.mapping.delete")}
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!productId) return;
            run(() => saveRuleAction({ profileId: profile.id, sizePrefix: prefix.trim(), productId }), "stock.mapping.saved", () => setPrefix(""));
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("stock.mapping.prefix")}
            <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder={t("stock.mapping.prefixPlaceholder")} maxLength={60} className="w-48" list={`prefixes-${profile.id}`} data-testid="rule-prefix" />
            <datalist id={`prefixes-${profile.id}`}>
              {profile.prefixes.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t("stock.mapping.product")}
            <select className={`${selectClass} block w-64`} value={productId} onChange={(e) => setProductId(e.target.value)} data-testid="rule-product">
              <option value="">{t("stock.mapping.selectProduct")}</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" size="sm" disabled={pending || !productId} data-testid="rule-add">
            <Plus className="size-3.5" />
            {t("stock.mapping.addRule")}
          </Button>
        </form>

        {profile.prefixes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{t("stock.mapping.detected")}:</span>
            {profile.prefixes.map((p) => (
              <Button key={p} type="button" variant="outline" size="xs" onClick={() => setPrefix(p)} title={t("stock.mapping.useGroup", { group: p })}>
                {p}
              </Button>
            ))}
          </div>
        )}

        <div className="space-y-2 rounded-lg bg-muted/40 p-3">
          <p className="text-xs font-medium">{t("stock.mapping.test.title")}</p>
          <p className="text-xs text-muted-foreground">{t("stock.mapping.test.hint")}</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("stock.mapping.test.size")}
              <select className={`${selectClass} block`} value={testSize} onChange={(e) => setTestSize(e.target.value)} aria-label={t("stock.mapping.test.size")}>
                {profile.sizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("stock.mapping.test.color")}
              <select className={`${selectClass} block`} value={testColor} onChange={(e) => setTestColor(e.target.value)} aria-label={t("stock.mapping.test.color")}>
                {profile.colors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            {preview && (
              <p className="pb-1.5 text-sm" data-testid="rule-test-result">
                {preview.ok
                  ? t("stock.mapping.test.result", { product: productName(preview.productId), color: preview.color, size: preview.size })
                  : t("stock.mapping.test.unmatched", { reason: t(`print.blank.reasons.${preview.reason}` as TranslationKey) })}
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function RuleEditor({ profiles, products, rules }: { profiles: RuleProfile[]; products: ProductOption[]; rules: RuleView[] }) {
  const t = useT();
  if (products.length === 0) return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("stock.mapping.noProducts")}</p>;
  if (profiles.length === 0) return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("stock.mapping.noProfiles")}</p>;
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">{t("stock.mapping.description")}</p>
      {profiles.map((p) => (
        <ProfileRules key={p.id} profile={p} products={products} rules={rules} />
      ))}
    </div>
  );
}
