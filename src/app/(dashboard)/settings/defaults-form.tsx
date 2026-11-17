"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Option, TaxonomyOption } from "@/lib/etsy/options";
import type { WhenMade, WhoMade } from "@/lib/listing-types";
import { saveDefaultsAction } from "./actions";

export type DefaultsFormProps = {
  initial: {
    shippingProfileId: string | null;
    returnPolicyId: string | null;
    readinessStateId: string | null;
    productionPartnerIds: string[];
    taxonomyId: number | null;
    whoMade: WhoMade;
    whenMade: WhenMade;
  };
  shippingProfiles: Option[];
  returnPolicies: Option[];
  readinessStates: Option[];
  productionPartners: Option[];
  taxonomy: TaxonomyOption[];
  whoMadeOptions: Option[];
  whenMadeOptions: Option[];
  loadError: string | null;
  connected: boolean;
};

const NONE = "__none__";

function OptionSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  allowNone = true,
}: {
  id: string;
  value: string | null;
  onChange: (v: string | null) => void;
  options: Option[];
  placeholder: string;
  allowNone?: boolean;
}) {
  const items = useMemo(
    () => (allowNone ? [{ value: NONE, label: "Seçilmedi" }, ...options] : options),
    [options, allowNone],
  );
  return (
    <Select
      value={value ?? (allowNone ? NONE : null)}
      onValueChange={(v) => onChange(v === NONE || v == null ? null : String(v))}
      items={items}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function DefaultsForm(props: DefaultsFormProps) {
  const { initial } = props;
  const [pending, startTransition] = useTransition();
  const [shipping, setShipping] = useState(initial.shippingProfileId);
  const [returnPolicy, setReturnPolicy] = useState(initial.returnPolicyId);
  const [readiness, setReadiness] = useState(initial.readinessStateId);
  const [partners, setPartners] = useState<string[]>(initial.productionPartnerIds);
  const [taxonomyId, setTaxonomyId] = useState<number | null>(initial.taxonomyId);
  const [whoMade, setWhoMade] = useState<string>(initial.whoMade);
  const [whenMade, setWhenMade] = useState<string>(initial.whenMade);
  const [query, setQuery] = useState("");

  const selectedTaxonomy = props.taxonomy.find((t) => t.id === taxonomyId);
  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return [];
    return props.taxonomy.filter((t) => t.path.toLocaleLowerCase("tr").includes(q)).slice(0, 30);
  }, [query, props.taxonomy]);

  function togglePartner(id: string, checked: boolean) {
    setPartners((prev) => (checked ? [...new Set([...prev, id])] : prev.filter((p) => p !== id)));
  }

  function save() {
    startTransition(async () => {
      const res = await saveDefaultsAction({
        shippingProfileId: shipping,
        returnPolicyId: returnPolicy,
        readinessStateId: readiness,
        productionPartnerIds: partners,
        taxonomyId,
        whoMade: whoMade as WhoMade,
        whenMade: whenMade as WhenMade,
      });
      if (res.ok) toast.success("Ayarlar kaydedildi");
      else toast.error(res.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Varsayılan Listeleme Ayarları</CardTitle>
        <CardDescription>Bu değerler, ilanlar Etsy&apos;ye gönderilirken eksik alanlar için kullanılır.</CardDescription>
      </CardHeader>
      <CardContent>
        {!props.connected && <p className="mb-4 text-sm text-muted-foreground">Önce Etsy&apos;ye bağlanın.</p>}
        <fieldset disabled={!props.connected} className="min-w-0 space-y-5">
        {props.loadError && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            Etsy&apos;den seçenekler alınamadı: {props.loadError}
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="shipping">Kargo profili</Label>
            <OptionSelect id="shipping" value={shipping} onChange={setShipping} options={props.shippingProfiles} placeholder="Kargo profili seçin" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return">İade politikası</Label>
            <OptionSelect id="return" value={returnPolicy} onChange={setReturnPolicy} options={props.returnPolicies} placeholder="İade politikası seçin" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="readiness">Hazırlık süresi (processing profile)</Label>
            <OptionSelect id="readiness" value={readiness} onChange={setReadiness} options={props.readinessStates} placeholder="Hazırlık süresi seçin" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whomade">Kim üretti?</Label>
            <OptionSelect id="whomade" value={whoMade} onChange={(v) => v && setWhoMade(v)} options={props.whoMadeOptions} placeholder="Seçin" allowNone={false} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whenmade">Ne zaman üretildi?</Label>
            <OptionSelect id="whenmade" value={whenMade} onChange={(v) => v && setWhenMade(v)} options={props.whenMadeOptions} placeholder="Seçin" allowNone={false} />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Üretim ortakları</Label>
          {props.productionPartners.length === 0 ? (
            <p className="text-sm text-muted-foreground">Üretim ortağı bulunamadı.</p>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {props.productionPartners.map((p) => (
                <label key={p.value} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={partners.includes(p.value)} onCheckedChange={(c) => togglePartner(p.value, c === true)} />
                  {p.label}
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="taxonomy-search">Kategori (taxonomy)</Label>
          <p className="text-sm">
            Seçili:{" "}
            <span className="font-medium">
              {selectedTaxonomy ? selectedTaxonomy.path : taxonomyId ? `#${taxonomyId}` : "Seçilmedi"}
            </span>
            {taxonomyId !== null && (
              <Button variant="link" size="xs" onClick={() => setTaxonomyId(null)}>
                Temizle
              </Button>
            )}
          </p>
          <Input id="taxonomy-search" placeholder="Kategori ara (ör. mug, poster, tote)" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query.trim() !== "" && (
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
              {matches.length === 0 && <li className="p-2 text-muted-foreground">Sonuç yok.</li>}
              {matches.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left hover:bg-muted"
                    onClick={() => {
                      setTaxonomyId(t.id);
                      setQuery("");
                    }}
                  >
                    {t.path}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button onClick={save} disabled={pending || !props.connected}>
          <Save /> {pending ? "Kaydediliyor..." : "Kaydet"}
        </Button>
        </fieldset>
      </CardContent>
    </Card>
  );
}
