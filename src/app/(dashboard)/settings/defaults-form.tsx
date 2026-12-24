"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useMemo, useState } from "react";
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
import { useT } from "@/lib/i18n/client";
import { saveDefaultsAction } from "./actions";

export type DefaultsFormProps = {
  recordId:string|null;
  canApplyToDrafts:boolean;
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
  scope?: "all" | "general" | "production";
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
  const t = useT();
  const items = useMemo(
    () => (allowNone ? [{ value: NONE, label: t("st.defaults.notChosen") }, ...options] : options),
    [options, allowNone, t],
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
  const { initial, scope = "all" } = props;
  const showGeneral = scope !== "production";
  const showProduction = scope !== "general";
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [shipping, setShipping] = useState(initial.shippingProfileId);
  const [returnPolicy, setReturnPolicy] = useState(initial.returnPolicyId);
  const [readiness, setReadiness] = useState(initial.readinessStateId);
  const [partners, setPartners] = useState<string[]>(initial.productionPartnerIds);
  const [taxonomyId, setTaxonomyId] = useState<number | null>(initial.taxonomyId);
  const [whoMade, setWhoMade] = useState<string>(initial.whoMade);
  const [whenMade, setWhenMade] = useState<string>(initial.whenMade);
  const [query, setQuery] = useState("");
  const [applyToDrafts, setApplyToDrafts] = useState(props.canApplyToDrafts);

  const partnerOptions = props.loadError ? props.productionPartners : [
    ...props.productionPartners,
    ...partners.filter((id) => !props.productionPartners.some((p) => p.value === id)).map((id) => ({ value: id, label: t("st.production.missingPartner", { id }) })),
  ];

  const selectedTaxonomy = props.taxonomy.find((x) => x.id === taxonomyId);
  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    if (!q) return [];
    return props.taxonomy.filter((x) => x.path.toLocaleLowerCase("tr").includes(q)).slice(0, 30);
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
      }, { applyToDrafts:props.canApplyToDrafts&&applyToDrafts, scope,expectedId:props.recordId });
      if (!res.ok) return void toast.error(res.error);
      if (res.data) toast.success(t("defsync.applied", { listings: res.data.listings, profiles: res.data.profiles, dirty: res.data.markedDirty }));
      else toast.success(t("st.defaults.saved"));
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(showGeneral ? "st.defaults.title" : "st.production.title")}</CardTitle>
        <CardDescription>{t(showGeneral ? "st.defaults.description" : "st.production.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {!props.connected && <p className="mb-4 text-sm text-muted-foreground">{t("st.defaults.connectFirst")}</p>}
        <fieldset disabled={!props.connected} className="min-w-0 space-y-5">
        {props.loadError && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {t("st.defaults.loadError", { error: props.loadError })}
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {showGeneral && <>
          <div className="space-y-1.5">
            <Label htmlFor="shipping">{t("st.defaults.shipping")}</Label>
            <OptionSelect id="shipping" value={shipping} onChange={setShipping} options={props.shippingProfiles} placeholder={t("st.defaults.pickShipping")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return">{t("st.defaults.returnPolicy")}</Label>
            <OptionSelect id="return" value={returnPolicy} onChange={setReturnPolicy} options={props.returnPolicies} placeholder={t("st.defaults.pickReturn")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="readiness">{t("st.defaults.readiness")}</Label>
            <OptionSelect id="readiness" value={readiness} onChange={setReadiness} options={props.readinessStates} placeholder={t("st.defaults.pickReadiness")} />
          </div>
          </>}
          {showProduction && <>
          <div className="space-y-1.5">
            <Label htmlFor="whomade">{t("st.defaults.whoMade")}</Label>
            <OptionSelect id="whomade" value={whoMade} onChange={(v) => v && setWhoMade(v)} options={props.whoMadeOptions} placeholder={t("st.defaults.pick")} allowNone={false} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whenmade">{t("st.defaults.whenMade")}</Label>
            <OptionSelect id="whenmade" value={whenMade} onChange={(v) => v && setWhenMade(v)} options={props.whenMadeOptions} placeholder={t("st.defaults.pick")} allowNone={false} />
          </div>
          </>}
        </div>

        {showProduction && <div className="space-y-2">
          <Label>{t("st.defaults.partners")}</Label>
          {partnerOptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("st.defaults.noPartners")}</p>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {partnerOptions.map((p) => (
                <label key={p.value} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={partners.includes(p.value)} onCheckedChange={(c) => togglePartner(p.value, c === true)} />
                  {p.label}
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("st.production.partnerHint")}</p>
          <div className="rounded-lg border bg-muted/30 p-3 text-sm space-y-1">
            <p className="font-medium">{t("st.production.listingSpecific")}</p>
            <p className="text-muted-foreground">{t("st.production.supplyType")}</p>
            <p className="text-muted-foreground">{t("st.production.unsupported")}</p>
          </div>
        </div>}

        {showGeneral && <div className="space-y-2">
          <Label htmlFor="taxonomy-search">{t("st.defaults.category")}</Label>
          <p className="text-sm">
            {t("st.defaults.selected")}{" "}
            <span className="font-medium">
              {selectedTaxonomy ? selectedTaxonomy.path : taxonomyId ? `#${taxonomyId}` : t("st.defaults.notChosen")}
            </span>
            {taxonomyId !== null && (
              <Button variant="link" size="xs" onClick={() => setTaxonomyId(null)}>
                {t("st.defaults.clear")}
              </Button>
            )}
          </p>
          <Input id="taxonomy-search" placeholder={t("st.defaults.searchCategory")} value={query} onChange={(e) => setQuery(e.target.value)} />
          {query.trim() !== "" && (
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
              {matches.length === 0 && <li className="p-2 text-muted-foreground">{t("st.defaults.noResults")}</li>}
              {matches.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left hover:bg-muted"
                    onClick={() => {
                      setTaxonomyId(x.id);
                      setQuery("");
                    }}
                  >
                    {x.path}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>}

        {props.canApplyToDrafts&&<label className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-sm" data-testid="defaults-apply-drafts">
          <Checkbox checked={applyToDrafts} onCheckedChange={(c) => setApplyToDrafts(c === true)} className="mt-0.5" />
          <span>
            <span className="font-medium">{t("defsync.label")}</span>
            <span className="block text-xs text-muted-foreground">{t("defsync.hint")}</span>
          </span>
        </label>}

        <Button onClick={save} busy={pending} disabled={pending || !props.connected}>
          <Save /> {pending ? t("st.saving") : t("st.save")}
        </Button>
        </fieldset>
      </CardContent>
    </Card>
  );
}
