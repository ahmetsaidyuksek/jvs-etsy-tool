"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_FEE_CONFIG, type EtsyFeeConfig } from "@/lib/profiles/fees";
import { resetFeeConfigAction, saveFeeConfigAction } from "./actions";

type Form = { listingFee: string; transactionPct: string; paymentPct: string; paymentFixed: string; offsiteAdsPct: string };

/** Kayan nokta artefaktlarini (6.5000000001) onlemek icin yuvarlar. */
function fmt(n: number, digits: number): string {
  return String(Number(n.toFixed(digits)));
}

function toForm(c: Required<EtsyFeeConfig>): Form {
  return {
    listingFee: fmt(c.listingFeeCents / 100, 2),
    transactionPct: fmt(c.transactionRate * 100, 3),
    paymentPct: fmt(c.paymentRate * 100, 3),
    paymentFixed: fmt(c.paymentFixedCents / 100, 2),
    offsiteAdsPct: fmt(c.offsiteAdsRate * 100, 3),
  };
}

export function FeeCard({ initial }: { initial: Required<EtsyFeeConfig> }) {
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [pending, startTransition] = useTransition();

  function set<K extends keyof Form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function save() {
    startTransition(async () => {
      const num = (s: string) => Number(s.trim().replace(",", "."));
      const res = await saveFeeConfigAction({
        listingFee: num(form.listingFee),
        transactionPct: num(form.transactionPct),
        paymentPct: num(form.paymentPct),
        paymentFixed: num(form.paymentFixed),
        offsiteAdsPct: num(form.offsiteAdsPct),
      });
      if (res.ok) toast.success("Etsy ücretleri kaydedildi");
      else toast.error(res.error);
    });
  }

  function reset() {
    startTransition(async () => {
      const res = await resetFeeConfigAction();
      if (res.ok) {
        setForm(toForm(DEFAULT_FEE_CONFIG));
        toast.success("Varsayılan ücretler geri yüklendi");
      } else toast.error(res.error);
    });
  }

  const fields: { key: keyof Form; label: string; hint: string; unit: string }[] = [
    { key: "listingFee", label: "Listeleme ücreti", hint: "İlan başına", unit: "$" },
    { key: "transactionPct", label: "İşlem ücreti", hint: "Fiyat + kargo üzerinden", unit: "%" },
    { key: "paymentPct", label: "Ödeme işleme oranı", hint: "Fiyat + kargo üzerinden", unit: "%" },
    { key: "paymentFixed", label: "Ödeme işleme sabit ücreti", hint: "Sipariş başına", unit: "$" },
    { key: "offsiteAdsPct", label: "Offsite Ads oranı", hint: "0 = kapalı", unit: "%" },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Etsy Ücretleri</CardTitle>
        <CardDescription>
          Profillerdeki kâr ve marj hesabında kullanılır. Etsy ücretleri değişirse buradan güncelleyin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {fields.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={`fee-${f.key}`}>
                {f.label} ({f.unit})
              </Label>
              <Input
                id={`fee-${f.key}`}
                inputMode="decimal"
                value={form[f.key]}
                onChange={(e) => set(f.key, e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{f.hint}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={pending}>
            <Save /> {pending ? "Kaydediliyor..." : "Kaydet"}
          </Button>
          <Button variant="outline" onClick={reset} disabled={pending}>
            <RotateCcw /> Varsayılana dön
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
