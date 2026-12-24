"use client";

import { useTrackedTransition as useTransition, useBusyState } from "@/lib/ux/pending";

import { ETSY_WRITES_DISABLED_MESSAGE, ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FlaskConical, Library, Save, Send, Search, X } from "lucide-react";
import { PlanDialog } from "@/components/listings/plan-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SectionTabs, type SectionTabDef } from "@/components/section-tabs";
import { LISTING_TAB_ORDER, listingErrorCounts as errorCountsByTab } from "@/lib/section-tabs/listing-error-tabs";
import { firstErrorTab } from "@/lib/section-tabs/resolve";
import { Textarea } from "@/components/ui/textarea";
import {
  listingStateLabelT,
  whoMadeLabelT,
  whenMadeLabelT,
  type Option,
  type TaxonomyOption,
} from "@/lib/etsy/options";
import { useT } from "@/lib/i18n/client";
import {
  MAX_MATERIALS,
  MAX_TAGS,
  WHEN_MADE,
  WHO_MADE,
  type ListingState,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";
import {
  PRICE_MAX_USD,
  PRICE_MIN_USD,
  QUANTITY_MAX,
  QUANTITY_MIN,
  MATERIAL_MAX,
  SKU_MAX,
  TITLE_MAX,
  validateDescription,
  validateMaterial,
  validateTitle,
  validateTag,
} from "@/lib/etsy/limits";
import { getListingLibraryTagsAction, updateListingAction } from "@/app/(dashboard)/listings/actions";
import { appendLibraryTags } from "@/lib/tags/library";
import { TemplateCodeChips, TemplatePreview } from "@/components/templates/template-help";
import { resolveListingTexts, unknownCodeWarningT, type TemplateExtra } from "@/lib/templates/listing-template";
import { ImagesEditor } from "./images-editor";
import { TagInput } from "./tag-input";
import { VariationsCard } from "@/components/profiles/variations-card";
import { DEFAULT_FEE_CONFIG } from "@/lib/profiles/fees";
import { ListingVariationExtras } from "./listing-variation-extras";
import { updateVarForm, varStateForSave, type ListingVarState } from "./listing-variation-state";
import { basePriceCentsOf, validateForm, type DefaultHints, type FormErrors, type ListingFormValues } from "./form-values";

export type FormOptions = {
  shippingProfiles: Option[];
  returnPolicies: Option[];
  productionPartners: Option[];
  taxonomy: TaxonomyOption[];
  /** Etsy'den secenekler alinamadiysa mesaj */
  error: string | null;
};

export type ListingFormProps = {
  etsySections?: { id: string; title: string }[];
  etsySectionOverride?: string | null;
  folderDefault?: string | null;
  listingId: string;
  initial: ListingFormValues;
  currencyCode?: string;
  options: FormOptions;
  hints: DefaultHints;
  /** Magazadan iceri aktarilan ilan: tum alanlar devre disi, kaydetme/gonderme yok */
  readOnly?: boolean;
  /** Ilan bir profile bagli ve fiyat grubu henuz kilitli degil: fiyat duzenlemesi ilani profilden koparir (bilgi notu) */
  willDetachFromProfile?: boolean;
  /** Sablon kodlari icin SKU kodu, bolum adi ve SKU'daki tasarim sayisi */
  templateInfo?: TemplateExtra;
  /** Form sekmelerinden sonra eklenen sekmeler (hazirlik, reklam, kilitler...) */
  extraTabs?: SectionTabDef[];
};

const NONE = "__none__";
const TAXONOMY_RESULT_LIMIT = 40;
const BASE_STATES: ListingState[] = ["draft", "active", "inactive"];

type SelectItemDef = { value: string; label: string };

/** Secim kutusu. null degeri NONE ile temsil edilir. */
function NullableSelect({
  id,
  value,
  onChange,
  items,
  placeholder,
  noneLabel,
  disabled,
}: {
  id: string;
  value: string | null;
  onChange: (v: string | null) => void;
  items: SelectItemDef[];
  placeholder: string;
  noneLabel?: string;
  disabled?: boolean;
}) {
  const all = useMemo(
    () => (noneLabel ? [{ value: NONE, label: noneLabel }, ...items] : items),
    [items, noneLabel],
  );
  return (
    <Select
      value={value ?? (noneLabel ? NONE : null)}
      onValueChange={(v) => onChange(v === NONE || v == null ? null : String(v))}
      items={all}
      disabled={disabled}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {all.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Salt okunur ilanda sekme icerigini devre disi birakir (sekme cubugu etkin kalir). */
function Guard({ readOnly, children }: { readOnly: boolean; children: React.ReactNode }) {
  return (
    <fieldset disabled={readOnly} inert={readOnly} className={readOnly ? "min-w-0 space-y-6 opacity-70" : "min-w-0 space-y-6"}>
      {children}
    </fieldset>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  );
}

export function ListingForm({ etsySections = [], etsySectionOverride = null, folderDefault, listingId, initial, currencyCode = "USD", options, hints, readOnly = false, willDetachFromProfile = false, templateInfo, extraTabs = [] }: ListingFormProps) {
  const t = useT();
  const [activeTab, setActiveTab] = useState<string>("temel");
  const router = useRouter();
  const [values, setValues] = useState<ListingFormValues>(initial);
  const [summary, setSummary] = useState<string[]>([]);
  const [sectionChoice, setSectionChoice] = useState(etsySectionOverride ?? "");
  const [planOpen, setPlanOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [taxQuery, setTaxQuery] = useState("");
  // Canli dogrulama: kayitli veri kurallara uymuyorsa da sayfa acilir ve hata kirmizi gorunur.
  const errors: FormErrors = useMemo(() => validateForm(values, t).errors, [values, t]);

  function set<K extends keyof ListingFormValues>(key: K, value: ListingFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const [libraryBusy, setLibraryBusy] = useBusyState(false);

  /** Bölüm + profil etiket kütüphanesini mevcut etiketlere ekler (13'e kadar); kaydedilmez, kullanıcı gözden geçirir. */
  async function addLibraryTags() {
    setLibraryBusy(true);
    const res = await getListingLibraryTagsAction(listingId);
    setLibraryBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if (res.tags.length === 0) {
      toast.info(t("lf.form.libraryEmpty"));
      return;
    }
    const r = appendLibraryTags(values.tags, res.tags, MAX_TAGS);
    if (r.added.length === 0) {
      toast.info(r.skippedForLimit > 0 ? t("lf.form.limitFull", { max: MAX_TAGS }) : t("lf.form.allPresent"));
      return;
    }
    set("tags", r.tags);
    toast.success(r.skippedForLimit > 0 ? t("lf.form.addedSkipped", { count: r.added.length, skipped: r.skippedForLimit, max: MAX_TAGS }) : t("lf.form.added", { count: r.added.length }));
  }

  function setVarState(fn: (s: ListingVarState) => ListingVarState) {
    setValues((prev) => ({ ...prev, varState: fn(prev.varState) }));
  }

  const basePriceCents = basePriceCentsOf(values);

  // Etsy'ye gidecek hali: sablon kodlari formdaki guncel degerlerle cozulur (sunucudaki gonderim ayni kurali kullanir)
  const texts = useMemo(() => {
    const base = basePriceCents ?? 0;
    const parts = varStateForSave(values.varState, basePriceCents).parts;
    const r = resolveListingTexts(
      {
        title: values.title.trim(),
        description: values.description.trim(),
        price: base,
        variations: parts.rows.map((r) => ({ propertyName: r.propertyName, value: r.value, isEnabled: true, price: null })),
        priceMatrix: parts.priceMatrix,
      },
      { skuCode: values.sku.trim() || null, ...templateInfo },
    );
    const errs: string[] = [];
    if (r.titleError) errs.push(t("lim.titleCode"));
    else if (values.title.trim()) {
      const e = validateTitle(r.title, t);
      if (e) errs.push(t("lf.form.outTitle", { error: e }));
    }
    if (values.description.trim()) {
      const e = validateDescription(r.description, t);
      if (e) errs.push(t("lf.form.outDescription", { error: e }));
    }
    return {
      ...r,
      errors: errs,
      warnings: [...r.unknown.map(unknownCodeWarningT(t)), ...r.empty.map((c) => t("lf.form.codeEmpty", { code: c }))],
      hasCodes: /\{[A-Za-z_]+\}/.test(values.title + values.description),
    };
  }, [basePriceCents, values.title, values.description, values.varState, values.sku, templateInfo, t]);

  const taxonomyMatches = useMemo(() => {
    const q = taxQuery.trim().toLocaleLowerCase("tr");
    if (!q) return [];
    return options.taxonomy.filter((t) => t.path.toLocaleLowerCase("tr").includes(q)).slice(0, TAXONOMY_RESULT_LIMIT);
  }, [taxQuery, options.taxonomy]);

  const selectedTaxonomyPath =
    values.taxonomyId == null
      ? null
      : (options.taxonomy.find((t) => t.id === values.taxonomyId)?.path ?? `#${values.taxonomyId}`);

  const stateItems: SelectItemDef[] = useMemo(() => {
    const states = values.state && !BASE_STATES.includes(values.state) ? [...BASE_STATES, values.state] : BASE_STATES;
    return states.map((s) => ({ value: s, label: listingStateLabelT(t, s) }));
  }, [values.state, t]);

  const whoMadeItems = WHO_MADE.map((v) => ({ value: v, label: whoMadeLabelT(t, v) }));
  const whenMadeItems = WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabelT(t, v) }));

  function togglePartner(id: string, checked: boolean) {
    set(
      "productionPartnerIds",
      checked ? [...new Set([...values.productionPartnerIds, id])] : values.productionPartnerIds.filter((p) => p !== id),
    );
  }

  function submit(push: boolean) {
    if (readOnly || pending) return;
    const result = validateForm(values, t);
    setSummary(result.messages);
    const input = result.input;
    if (!input) {
      const first = firstErrorTab(LISTING_TAB_ORDER.map((id) => ({ id, errorCount: errorCountsByTab(result.errors)[id] })));
      if (first) setActiveTab(first);
      toast.error(t("lf.form.fixErrors"));
      return;
    }

    startTransition(async () => {
      const res = await updateListingAction(listingId, { ...input, etsySectionOverride: sectionChoice || null }, { push });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.pushError) toast.error(t("lf.form.savedPushFailed", { error: res.pushError }));
      else toast.success(res.pushed ? t("lf.form.savedPushed") : t("lf.form.saved"));
      router.refresh();
    });
  }

  const titleLen = values.title.length;
  const descLen = values.description.length;

  const errorCounts = errorCountsByTab(errors);
  const formTabs: SectionTabDef[] = [
    { id: "temel", label: t("lf.form.basic"), badge: errorCounts["temel"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section title={t("lf.form.basic")}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="title">{t("lf.form.title")}</Label>
            <span className={`text-xs tabular-nums ${titleLen > TITLE_MAX ? "text-destructive" : "text-muted-foreground"}`}>
              {titleLen}/{TITLE_MAX}
            </span>
          </div>
          <Input
            id="title"
            maxLength={TITLE_MAX}
            value={values.title}
            aria-invalid={errors.title ? true : undefined}
            onChange={(e) => set("title", e.target.value)}
            placeholder={t("lf.form.titlePlaceholder")}
          />
          <FieldError message={errors.title} />
          <TemplateCodeChips targetId="title" value={values.title} onChange={(v) => set("title", v)} exclude={["title"]} />
        </div>

        {/* Geniş ekranda açıklama ve önizleme yan yana, dar ekranda alt alta */}
        <div className={texts.hasCodes ? "grid items-start gap-4 lg:grid-cols-2" : undefined}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="description">{t("lf.form.description")}</Label>
            <span className={`text-xs tabular-nums ${descLen > 13000 ? "text-destructive" : "text-muted-foreground"}`}>
              {descLen}/13000
            </span>
          </div>
          <Textarea
            id="description"
            value={values.description}
            aria-invalid={errors.description ? true : undefined}
            onChange={(e) => set("description", e.target.value)}
            className="min-h-64"
            placeholder={t("lf.form.descriptionPlaceholder")}
          />
          <FieldError message={errors.description} />
          <TemplateCodeChips targetId="description" value={values.description} onChange={(v) => set("description", v)} />
        </div>

        {texts.hasCodes && (
          <div className="space-y-2 lg:pt-6" data-testid="listing-template-preview">
            <TemplatePreview label={t("lf.form.previewTitle")} text={texts.title} />
            <TemplatePreview label={t("lf.form.previewDescription")} text={texts.description} errors={texts.errors} warnings={texts.warnings} tall />
          </div>
        )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="price">{t("lf.form.price", { min: PRICE_MIN_USD.toFixed(2), max: PRICE_MAX_USD.toLocaleString("en-US") })}</Label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">
                {currencyCode}
              </span>
              <Input
                id="price"
                inputMode="decimal"
                className="pl-14"
                placeholder="0.00"
                value={values.price}
                aria-invalid={errors.price ? true : undefined}
                onChange={(e) => set("price", e.target.value)}
              />
            </div>
            <FieldError message={errors.price} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quantity">{t("lf.form.quantity", { min: QUANTITY_MIN, max: QUANTITY_MAX })}</Label>
            <Input
              id="quantity"
              inputMode="numeric"
              value={values.quantity}
              aria-invalid={errors.quantity ? true : undefined}
              onChange={(e) => set("quantity", e.target.value)}
            />
            <FieldError message={errors.quantity} />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="sku">SKU</Label>
              <span className={`text-xs tabular-nums ${values.sku.length > SKU_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                {values.sku.length}/{SKU_MAX}
              </span>
            </div>
            <Input
              id="sku"
              maxLength={SKU_MAX}
              value={values.sku}
              aria-invalid={errors.sku ? true : undefined}
              onChange={(e) => set("sku", e.target.value)}
            />
            <FieldError message={errors.sku} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="state">{t("lf.form.state")}</Label>
            <NullableSelect
              id="state"
              value={values.state}
              onChange={(v) => v && set("state", v as ListingState)}
              items={stateItems}
              placeholder={t("lf.form.statePlaceholder")}
            />
          </div>
        </div>
      </Section>
      </Guard>
    ) },
    { id: "etiketler", label: t("lf.form.tagsTab"), badge: errorCounts["etiketler"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section
        title={t("lf.form.tagsTab")}
        description={t("lf.form.tagsDescription")}
      >
        <div className="space-y-1.5">
          <Label htmlFor="tags">{t("lf.form.tags")}</Label>
          <TagInput
            id="tags"
            value={values.tags}
            onChange={(next) => set("tags", next)}
            max={MAX_TAGS}
            noun={t("lf.nouns.tag")}
            validate={(s) => validateTag(s, t)}
            error={errors.tags}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addLibraryTags} disabled={libraryBusy || readOnly}>
              <Library /> {t("lf.form.addLibrary")}
            </Button>
            <span className="text-xs text-muted-foreground">{t("lf.form.libraryHint", { max: MAX_TAGS })}</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="materials">{t("lf.form.materials")}</Label>
          <TagInput
            id="materials"
            value={values.materials}
            onChange={(next) => set("materials", next)}
            max={MAX_MATERIALS}
            noun={t("lf.nouns.material")}
            maxLength={MATERIAL_MAX}
            validate={(s) => validateMaterial(s, t)}
            placeholder={t("lf.form.materialsPlaceholder")}
            error={errors.materials}
          />
        </div>
      </Section>
      </Guard>
    ) },
    { id: "etsy", label: t("lf.form.etsyTab"), badge: errorCounts["etsy"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section title={t("lf.form.etsyTab")} description={t("lf.form.etsyDescription")}>
        {options.error && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {t("lf.form.etsyLoadError", { error: options.error })}
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="listing-etsy-section">{t("sections.remoteTitle")}</Label>
          <select id="listing-etsy-section" className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={sectionChoice} onChange={event => setSectionChoice(event.target.value)}>
            <option value="">{t("sections.folderDefault")}{folderDefault && " · #" + folderDefault}</option>
            {sectionChoice && !etsySections.some(item => item.id === sectionChoice) &&
              <option disabled value={sectionChoice}>{t("sections.stale")} #{sectionChoice}</option>}
            {etsySections.map(item => <option key={item.id} value={item.id}>{item.title} · #{item.id}</option>)}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="taxonomy-search">{t("lf.form.category")}</Label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t("lf.form.selected")}</span>
            <span className="font-medium">{selectedTaxonomyPath ?? t("lf.form.defaultSettings")}</span>
            {values.taxonomyId !== null && (
              <Button type="button" variant="link" size="xs" onClick={() => set("taxonomyId", null)}>
                <X /> {t("lf.form.clear")}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("lf.form.defaultCategory", { value: hints.taxonomy ?? t("lf.form.notInSettings") })}
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="taxonomy-search"
              className="pl-8"
              placeholder={t("lf.form.categorySearch")}
              value={taxQuery}
              onChange={(e) => setTaxQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </div>
          {taxQuery.trim() !== "" && (
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
              {taxonomyMatches.length === 0 && <li className="p-2 text-muted-foreground">{t("lf.form.noResults")}</li>}
              {taxonomyMatches.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left hover:bg-muted"
                    onClick={() => {
                      set("taxonomyId", tx.id);
                      setTaxQuery("");
                    }}
                  >
                    {tx.path}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <FieldError message={errors.taxonomyId} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="who-made">{t("lf.form.whoMade")}</Label>
            <NullableSelect
              id="who-made"
              value={values.whoMade}
              onChange={(v) => v && set("whoMade", v as WhoMade)}
              items={whoMadeItems}
              placeholder={t("lf.form.pick")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="when-made">{t("lf.form.whenMade")}</Label>
            <NullableSelect
              id="when-made"
              value={values.whenMade}
              onChange={(v) => v && set("whenMade", v as WhenMade)}
              items={whenMadeItems}
              placeholder={t("lf.form.pick")}
            />
            <FieldError message={errors.whenMade} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
          <div>
            <Label htmlFor="is-digital">{t("lf.form.digital")}</Label>
            <p className="text-xs text-muted-foreground">{t("lf.form.digitalHint")}</p>
          </div>
          <Switch
            id="is-digital"
            checked={values.isDigital}
            onCheckedChange={(checked) => set("isDigital", checked)}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="shipping">{t("lf.form.shipping")}</Label>
            <NullableSelect
              id="shipping"
              value={values.shippingProfileId}
              onChange={(v) => set("shippingProfileId", v)}
              items={options.shippingProfiles}
              placeholder={t("lf.form.useDefault")}
              noneLabel={t("lf.form.useDefault")}
              disabled={values.isDigital}
            />
            <p className="text-xs text-muted-foreground">{t("lf.form.defaultIs", { value: hints.shipping ?? t("lf.form.notInSettings") })}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return">{t("lf.form.returnPolicy")}</Label>
            <NullableSelect
              id="return"
              value={values.returnPolicyId}
              onChange={(v) => set("returnPolicyId", v)}
              items={options.returnPolicies}
              placeholder={t("lf.form.useDefault")}
              noneLabel={t("lf.form.useDefault")}
              disabled={values.isDigital}
            />
            <p className="text-xs text-muted-foreground">{t("lf.form.defaultIs", { value: hints.returnPolicy ?? t("lf.form.notInSettings") })}</p>
          </div>
        </div>

        <div className="space-y-2">
          <Label>{t("lf.form.partners")}</Label>
          {options.productionPartners.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("lf.form.noPartners")}</p>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {options.productionPartners.map((p) => (
                <label key={p.value} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={values.productionPartnerIds.includes(p.value)}
                    onCheckedChange={(c) => togglePartner(p.value, c === true)}
                  />
                  {p.label}
                </label>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {t("lf.form.partnersDefault", { value: hints.partners.length ? hints.partners.join(", ") : t("lf.form.none") })}
          </p>
        </div>
      </Section>
      </Guard>
    ) },
    { id: "varyasyonlar", label: t("lf.form.variationsTab"), badge: errorCounts["varyasyonlar"], badgeTone: "error", anchors: ["fiyat", "bedenler"], content: (
      <Guard readOnly={readOnly}>
      <VariationsCard
        listing
        readOnly={readOnly}
        form={values.varState.form}
        onForm={(fn) => setVarState((st) => updateVarForm(st, fn))}
        errors={{ ...(errors.variations ? { variations: errors.variations } : {}), ...(errors.pricing ? { variations: errors.pricing } : {}), ...(errors.price ? { price: errors.price } : {}) }}
        pricing={{
          basePrice: values.price,
          baseCost: "",
          buyerShipping: "",
          onBasePrice: (v) => set("price", v),
          onBaseCost: () => {},
          onBuyerShipping: () => {},
          feeConfig: DEFAULT_FEE_CONFIG,
          errors: errors.price ? { price: errors.price } : undefined,
        }}
        extraPanel={<ListingVariationExtras state={values.varState} onChange={setVarState} />}
      />
      {willDetachFromProfile && !readOnly && (
        <p className="rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground" data-testid="pricing-lock-notice">
          {t("lf.form.detachNote")}
        </p>
      )}
      </Guard>
    ) },
    { id: "gorseller", label: t("lf.form.imagesTab"), badge: errorCounts["gorseller"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section title={t("lf.form.imagesTab")}>
        <ImagesEditor rows={values.images} onChange={(next) => set("images", next)} error={errors.images} />
        <p className="text-xs text-muted-foreground">{t("lf.form.imagesHint")}</p>
      </Section>
      </Guard>
    ) },
  ];

  return (
    <form
      className="space-y-6"
      data-readonly={readOnly ? "true" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      {summary.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-medium">{t("lf.form.summaryTitle")}</p>
          <ul className="mt-1 list-disc pl-5">
            {summary.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <SectionTabs
        tabs={[...extraTabs.filter((t) => t.id === "hazirlik"), ...formTabs, ...extraTabs.filter((t) => t.id !== "hazirlik")]}
        active={activeTab}
        onActiveChange={setActiveTab}
        defaultTab="temel"
        ariaLabel={t("lf.form.tabsAria")}
      />


      <div className="sticky bottom-0 z-20 -mx-4 border-t bg-background/95 backdrop-blur md:-mx-6">
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 md:px-6">
          {readOnly ? (
            <>
              <span className="mr-auto text-sm text-muted-foreground">
                {t("lf.form.importedReadonly")}
              </span>
              <Link href="/listings" className={buttonVariants({ variant: "outline" })}>
                {t("lf.page.back")}
              </Link>
            </>
          ) : (
            <>
              <Link href="/listings" className={buttonVariants({ variant: "ghost" })}>
                {t("lf.form.cancel")}
              </Link>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setPlanOpen(true)} title={t("lf.form.planTitle")}>
                <FlaskConical /> {t("lf.form.plan")}
              </Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => submit(false)}>
                <Save /> {pending ? t("lf.form.saving") : t("lf.form.save")}
              </Button>
              <Button
                type="button"
                busy={pending} disabled={pending || !ETSY_WRITES_ENABLED}
                title={ETSY_WRITES_ENABLED ? undefined : ETSY_WRITES_DISABLED_MESSAGE}
                onClick={() => submit(true)}
              >
                <Send /> {pending ? t("lf.form.sending") : t("lf.form.send")}
              </Button>
            </>
          )}
        </div>
      </div>
      <PlanDialog open={planOpen} onOpenChange={setPlanOpen} targets={[{ id: listingId, label: values.title || t("lf.form.fallbackListing") }]} />
    </form>
  );
}
