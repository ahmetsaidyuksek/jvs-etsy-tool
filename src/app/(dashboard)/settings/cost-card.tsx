"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useState } from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CostDefaults } from "@/lib/settings";
import { useT } from "@/lib/i18n/client";
import { saveCostDefaultsAction } from "./actions";

const KEYS = ["print", "packaging", "shipping", "other"] as const;

/** Genel urun maliyetleri: her satilan kaleme eklenen sabit giderler (bos urun maliyeti Katalog'da modelde, beden basina). */
export function CostCard({ initial,recordId }: { initial: CostDefaults;recordId:string|null }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Record<(typeof KEYS)[number], string>>(() => Object.fromEntries(KEYS.map((k) => [k, initial[k] ? String(initial[k]) : ""])) as Record<(typeof KEYS)[number], string>);
  const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : 0);
  const total = KEYS.reduce((a, k) => a + (Number.isFinite(num(form[k])) ? num(form[k]) : 0), 0);
  function save() {
    start(async () => {
      const r = await saveCostDefaultsAction({ print: num(form.print), packaging: num(form.packaging), shipping: num(form.shipping), other: num(form.other) },recordId);
      if (r.ok) toast.success(t("costs.saved"));
      else toast.error(r.error);
    });
  }
  return (
    <Card data-testid="cost-card">
      <CardHeader>
        <CardTitle>{t("costs.title")}</CardTitle>
        <CardDescription>{t("costs.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-4">
          {KEYS.map((k) => (
            <div key={k} className="space-y-1.5">
              <Label htmlFor={`cost-${k}`}>{t(`costs.${k}`)}</Label>
              <span className="flex items-center gap-1">
                <span className="text-muted-foreground">$</span>
                <Input id={`cost-${k}`} inputMode="decimal" value={form[k]} placeholder="0" onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} />
              </span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={save} busy={pending} disabled={pending}>
            <Save /> {t("st.save")}
          </Button>
          <span className="text-sm text-muted-foreground">{t("costs.total", { total: `$${total.toFixed(2)}` })}</span>
        </div>
      </CardContent>
    </Card>
  );
}
