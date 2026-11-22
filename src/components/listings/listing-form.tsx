"use client";

import { ETSY_WRITES_DISABLED_MESSAGE, ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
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
  LISTING_STATE_LABELS,
  WHO_MADE_LABELS,
  whenMadeLabel,
  type Option,
  type TaxonomyOption,
} from "@/lib/etsy/options";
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
import { resolveListingTexts, unknownCodeWarning, type TemplateExtra } from "@/lib/templates/listing-template";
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
  listingId: string;
  initial: ListingFormValues;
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

export function ListingForm({ listingId, initial, options, hints, readOnly = false, willDetachFromProfile = false, templateInfo, extraTabs = [] }: ListingFormProps) {
  const [activeTab, setActiveTab] = useState<string>("temel");
  const router = useRouter();
  const [values, setValues] = useState<ListingFormValues>(initial);
  const [summary, setSummary] = useState<string[]>([]);
  const [planOpen, setPlanOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [taxQuery, setTaxQuery] = useState("");
  // Canli dogrulama: kayitli veri kurallara uymuyorsa da sayfa acilir ve hata kirmizi gorunur.
  const errors: FormErrors = useMemo(() => validateForm(values).errors, [values]);

  function set<K extends keyof ListingFormValues>(key: K, value: ListingFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const [libraryBusy, setLibraryBusy] = useState(false);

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
      toast.info("Bu ilanın bölümünde/profilinde etiket kütüphanesi boş.");
      return;
    }
    const r = appendLibraryTags(values.tags, res.tags, MAX_TAGS);
    if (r.added.length === 0) {
      toast.info(r.skippedForLimit > 0 ? `Etiket sınırı (${MAX_TAGS}) dolu; eklenemedi.` : "Kütüphane etiketlerinin hepsi zaten ekli.");
      return;
    }
    set("tags", r.tags);
    toast.success(`${r.added.length} etiket eklendi${r.skippedForLimit > 0 ? ` (${r.skippedForLimit} etiket ${MAX_TAGS} sınırı nedeniyle eklenmedi)` : ""}. Kaydetmeyi unutmayın.`);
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
    if (r.titleError) errs.push(r.titleError);
    else if (values.title.trim()) {
      const e = validateTitle(r.title);
      if (e) errs.push(`Gidecek başlık: ${e}`);
    }
    if (values.description.trim()) {
      const e = validateDescription(r.description);
      if (e) errs.push(`Gidecek açıklama: ${e}`);
    }
    return {
      ...r,
      errors: errs,
      warnings: [...r.unknown.map(unknownCodeWarning), ...r.empty.map((c) => `${c} kodu boş çözüldü (ilgili veri yok).`)],
      hasCodes: /\{[A-Za-z_]+\}/.test(values.title + values.description),
    };
  }, [basePriceCents, values.title, values.description, values.varState, values.sku, templateInfo]);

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
    return states.map((s) => ({ value: s, label: LISTING_STATE_LABELS[s] }));
  }, [values.state]);

  const whoMadeItems = WHO_MADE.map((v) => ({ value: v, label: WHO_MADE_LABELS[v] }));
  const whenMadeItems = WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabel(v) }));

  function togglePartner(id: string, checked: boolean) {
    set(
      "productionPartnerIds",
      checked ? [...new Set([...values.productionPartnerIds, id])] : values.productionPartnerIds.filter((p) => p !== id),
    );
  }

  function submit(push: boolean) {
    if (readOnly) return;
    const result = validateForm(values);
    setSummary(result.messages);
    const input = result.input;
    if (!input) {
      const first = firstErrorTab(LISTING_TAB_ORDER.map((id) => ({ id, errorCount: errorCountsByTab(result.errors)[id] })));
      if (first) setActiveTab(first);
      toast.error("Lütfen formdaki hataları düzeltin.");
      return;
    }

    startTransition(async () => {
      const res = await updateListingAction(listingId, input, { push });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.pushError) toast.error(`Kaydedildi ancak Etsy'ye gönderilemedi: ${res.pushError}`);
      else toast.success(res.pushed ? "Kaydedildi ve Etsy'ye gönderildi." : "Kaydedildi.");
      router.refresh();
    });
  }

  const titleLen = values.title.length;
  const descLen = values.description.length;

  const errorCounts = errorCountsByTab(errors);
  const formTabs: SectionTabDef[] = [
    { id: "temel", label: "Temel Bilgiler", badge: errorCounts["temel"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section title="Temel Bilgiler">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="title">Başlık</Label>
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
            placeholder="Örn. Retro Sunset Graphic Tee"
          />
          <FieldError message={errors.title} />
          <TemplateCodeChips targetId="title" value={values.title} onChange={(v) => set("title", v)} exclude={["title"]} />
        </div>

        {/* Geniş ekranda açıklama ve önizleme yan yana, dar ekranda alt alta */}
        <div className={texts.hasCodes ? "grid items-start gap-4 lg:grid-cols-2" : undefined}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="description">Açıklama</Label>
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
            placeholder="Ürünü, malzemeyi ve baskı süreçlerini anlatın."
          />
          <FieldError message={errors.description} />
          <TemplateCodeChips targetId="description" value={values.description} onChange={(v) => set("description", v)} />
        </div>

        {texts.hasCodes && (
          <div className="space-y-2 lg:pt-6" data-testid="listing-template-preview">
            <TemplatePreview label="Etsy'ye gidecek başlık" text={texts.title} />
            <TemplatePreview label="Etsy'ye gidecek açıklama" text={texts.description} errors={texts.errors} warnings={texts.warnings} tall />
          </div>
        )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="price">Fiyat (USD, {PRICE_MIN_USD.toFixed(2)} – {PRICE_MAX_USD.toLocaleString("en-US")})</Label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">
                $
              </span>
              <Input
                id="price"
                inputMode="decimal"
                className="pl-6"
                placeholder="0.00"
                value={values.price}
                aria-invalid={errors.price ? true : undefined}
                onChange={(e) => set("price", e.target.value)}
              />
            </div>
            <FieldError message={errors.price} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quantity">Adet ({QUANTITY_MIN}–{QUANTITY_MAX})</Label>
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
            <Label htmlFor="state">Durum</Label>
            <NullableSelect
              id="state"
              value={values.state}
              onChange={(v) => v && set("state", v as ListingState)}
              items={stateItems}
              placeholder="Durum seçin"
            />
          </div>
        </div>
      </Section>
      </Guard>
    ) },
    { id: "etiketler", label: "Etiketler ve Malzemeler", badge: errorCounts["etiketler"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section
        title="Etiketler ve Malzemeler"
        description="Yazıp Enter veya virgül tuşuna basın. Virgülle ayrılmış listeyi yapıştırarak birden çok ekleyebilirsiniz."
      >
        <div className="space-y-1.5">
          <Label htmlFor="tags">Etiketler</Label>
          <TagInput
            id="tags"
            value={values.tags}
            onChange={(next) => set("tags", next)}
            max={MAX_TAGS}
            noun="etiket"
            validate={validateTag}
            error={errors.tags}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addLibraryTags} disabled={libraryBusy || readOnly}>
              <Library /> Kütüphaneden etiket ekle
            </Button>
            <span className="text-xs text-muted-foreground">Bölüm + profil etiketleri forma eklenir (en fazla {MAX_TAGS}); kaydedene kadar değişmez.</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="materials">Malzemeler</Label>
          <TagInput
            id="materials"
            value={values.materials}
            onChange={(next) => set("materials", next)}
            max={MAX_MATERIALS}
            noun="malzeme"
            maxLength={MATERIAL_MAX}
            validate={validateMaterial}
            placeholder="Örn. cotton, ceramic (yalnızca harf, rakam, boşluk)"
            error={errors.materials}
          />
        </div>
      </Section>
      </Guard>
    ) },
    { id: "etsy", label: "Kategori ve Etsy Ayarları", badge: errorCounts["etsy"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section title="Kategori ve Etsy Ayarları" description="Boş bırakılan alanlarda Ayarlar sayfasındaki varsayılan kullanılır.">
        {options.error && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            Etsy seçenekleri alınamadı: {options.error}. Kategori, kargo ve iade alanları boş kalabilir; ilan yine de
            kaydedilir.
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="taxonomy-search">Kategori</Label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Seçili:</span>
            <span className="font-medium">{selectedTaxonomyPath ?? "Varsayılan (Ayarlar)"}</span>
            {values.taxonomyId !== null && (
              <Button type="button" variant="link" size="xs" onClick={() => set("taxonomyId", null)}>
                <X /> Temizle
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Varsayılan kategori: {hints.taxonomy ?? "Ayarlarda seçilmedi"}
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="taxonomy-search"
              className="pl-8"
              placeholder="Kategori ara (ör. mug, poster, tote)"
              value={taxQuery}
              onChange={(e) => setTaxQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </div>
          {taxQuery.trim() !== "" && (
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
              {taxonomyMatches.length === 0 && <li className="p-2 text-muted-foreground">Sonuç yok.</li>}
              {taxonomyMatches.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left hover:bg-muted"
                    onClick={() => {
                      set("taxonomyId", t.id);
                      setTaxQuery("");
                    }}
                  >
                    {t.path}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <FieldError message={errors.taxonomyId} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="who-made">Kim üretti?</Label>
            <NullableSelect
              id="who-made"
              value={values.whoMade}
              onChange={(v) => v && set("whoMade", v as WhoMade)}
              items={whoMadeItems}
              placeholder="Seçin"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="when-made">Ne zaman üretildi?</Label>
            <NullableSelect
              id="when-made"
              value={values.whenMade}
              onChange={(v) => v && set("whenMade", v as WhenMade)}
              items={whenMadeItems}
              placeholder="Seçin"
            />
            <FieldError message={errors.whenMade} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
          <div>
            <Label htmlFor="is-digital">Dijital ürün</Label>
            <p className="text-xs text-muted-foreground">Dijital ürünlerde kargo ve iade gerekmez.</p>
          </div>
          <Switch
            id="is-digital"
            checked={values.isDigital}
            onCheckedChange={(checked) => set("isDigital", checked)}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="shipping">Kargo profili</Label>
            <NullableSelect
              id="shipping"
              value={values.shippingProfileId}
              onChange={(v) => set("shippingProfileId", v)}
              items={options.shippingProfiles}
              placeholder="Varsayılanı kullan"
              noneLabel="Varsayılanı kullan"
              disabled={values.isDigital}
            />
            <p className="text-xs text-muted-foreground">Varsayılan: {hints.shipping ?? "Ayarlarda seçilmedi"}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return">İade politikası</Label>
            <NullableSelect
              id="return"
              value={values.returnPolicyId}
              onChange={(v) => set("returnPolicyId", v)}
              items={options.returnPolicies}
              placeholder="Varsayılanı kullan"
              noneLabel="Varsayılanı kullan"
              disabled={values.isDigital}
            />
            <p className="text-xs text-muted-foreground">Varsayılan: {hints.returnPolicy ?? "Ayarlarda seçilmedi"}</p>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Üretim ortakları</Label>
          {options.productionPartners.length === 0 ? (
            <p className="text-sm text-muted-foreground">Üretim ortağı bulunamadı.</p>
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
            Boş bırakılırsa varsayılan ortaklar: {hints.partners.length ? hints.partners.join(", ") : "yok"}
          </p>
        </div>
      </Section>
      </Guard>
    ) },
    { id: "varyasyonlar", label: "Varyasyonlar", badge: errorCounts["varyasyonlar"], badgeTone: "error", anchors: ["fiyat", "bedenler"], content: (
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
          Burada varyasyon, fiyat ya da kombinasyon değiştirirsen ilan profilden kopar; profil fiyat değişiklikleri bu ilana
          uygulanmaz (&apos;Profile geri bağla&apos; ile geri alınır).
        </p>
      )}
      </Guard>
    ) },
    { id: "gorseller", label: "Görseller", badge: errorCounts["gorseller"], badgeTone: "error", content: (
      <Guard readOnly={readOnly}>
      <Section title="Görseller">
        <ImagesEditor rows={values.images} onChange={(next) => set("images", next)} error={errors.images} />
        <p className="text-xs text-muted-foreground">Görseller URL ile eklenir.</p>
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
          <p className="font-medium">Kaydedilemedi, lütfen şunları düzeltin:</p>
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
        ariaLabel="İlan bölümleri"
      />


      <div className="sticky bottom-0 z-20 -mx-4 border-t bg-background/95 backdrop-blur md:-mx-6">
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 md:px-6">
          {readOnly ? (
            <>
              <span className="mr-auto text-sm text-muted-foreground">
                Mağazadan içe aktarıldı — salt okunur. Düzenleme ve kaydetme kapalı.
              </span>
              <Link href="/listings" className={buttonVariants({ variant: "outline" })}>
                Listelemelere dön
              </Link>
            </>
          ) : (
            <>
              <Link href="/listings" className={buttonVariants({ variant: "ghost" })}>
                İptal
              </Link>
              <Button type="button" variant="outline" disabled={pending} onClick={() => setPlanOpen(true)} title="Kayıtlı hâlini gösterir; önce Kaydet'e basın">
                <FlaskConical /> Deneme: Etsy&apos;ye ne gidecek?
              </Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => submit(false)}>
                <Save /> {pending ? "Kaydediliyor..." : "Kaydet"}
              </Button>
              <Button
                type="button"
                disabled={pending || !ETSY_WRITES_ENABLED}
                title={ETSY_WRITES_ENABLED ? undefined : ETSY_WRITES_DISABLED_MESSAGE}
                onClick={() => submit(true)}
              >
                <Send /> {pending ? "Gönderiliyor..." : "Kaydet ve Etsy'ye Gönder"}
              </Button>
            </>
          )}
        </div>
      </div>
      <PlanDialog open={planOpen} onOpenChange={setPlanOpen} targets={[{ id: listingId, label: values.title || "İlan" }]} />
    </form>
  );
}
