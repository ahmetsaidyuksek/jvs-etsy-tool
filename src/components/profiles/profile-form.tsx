"use client";

import { useTrackedTransition as useTransition, useBusyState } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Download, Info, MoreHorizontal, RefreshCw, Save, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useT } from "@/lib/i18n/client";
import { TagInput } from "@/components/listings/tag-input";
import { ListTable } from "@/components/ui/list-table";
import { TaxonomyDialog } from "@/components/bulk/taxonomy-picker";
import { createProfileAction, loadTaxonomyPropertiesAction, updateProfileAction } from "@/app/(dashboard)/profiles/actions";
import {
  applyProfilePropagationAction,
  previewProfileDiffAction,
  previewProfileSaveAction,
} from "@/app/(dashboard)/profiles/propagate-actions";
import type { ApplyResult, PropagationPreview } from "@/lib/profiles/propagate-service";
import { PropagationDialog } from "./propagation-dialog";
import { whenMadeLabel, type Option, type TaxonomyOption } from "@/lib/etsy/options";
import {
  DIMENSION_UNITS,
  MAX_MATERIALS,
  MAX_STYLES,
  MAX_STYLE_LENGTH,
  MAX_TAGS,
  WEIGHT_UNITS,
  WHEN_MADE,
  WHO_MADE,
  type DimensionUnit,
  type ListingAttribute,
  type WeightUnit,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";
import { DEFAULT_TEXT_CHAR_LIMIT } from "@/lib/personalization";
import { MATERIAL_MAX, QUANTITY_MAX, QUANTITY_MIN, validateMaterial, validateStyle, validateTag } from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { computeReadiness, type ReadinessDefaults } from "@/lib/profiles/readiness";
import {
  PROFILE_STEPS,
  errorCountsByStep,
  firstErrorStep,
  hasAdvancedError,
  readinessTarget,
  stepForErrorKey,
  type ProfileStepId,
} from "@/lib/profiles/steps";
import { profileInputSchema, type ProfileDTO, type ProfileInput } from "@/lib/profiles/types";
import { resolvePriceMode } from "@/lib/variations/combos";
import { modelProductCap } from "@/lib/variations/limits";
import { cn } from "@/lib/utils";
import { AttributesEditor, type AttributeLoadState } from "./attributes-editor";
import { CollapsiblePanel, FieldError, NONE, OptionSelect, Section, SimpleSelect, centsOf, dollars, nextKey, num } from "./form-parts";
import { VariationsCard } from "./variations-card";
import {
  baseOf,
  colorValuesOf,
  comboStats,
  effectivePrices,
  formFromModel,
  formToInput,
  formToModel,
  initialForm,
  templateAxisNames,
  templatePreviewData,
  type VarForm,
} from "./variation-state";
import { PersonalizationEditor, type PersonalizationState } from "./personalization-editor";
import { MediaSection } from "./media-section";
import type { ProfileModelMedia } from "@/components/catalog/profile-models-sync";
import type { ProfileChartModel } from "./profile-chart";
import { MockupLinksSection } from "./mockup-links-section";
import { type ProfileLinkDTO } from "@/lib/mockup-library/matching";
import type { LibraryState } from "@/lib/mockup-library/types";
import { ReadinessPanel } from "./readiness-panel";
import { ProfileStepper, useStepNavigation } from "./profile-stepper";
import { ProfileCopyDialog } from "./profile-copy-dialog";
import { TemplateCodeChips, TemplatePreview, useSyncedHeight } from "@/components/templates/template-help";
import { buildTemplateContext, resolveTemplate, unknownCodeWarning } from "@/lib/templates/listing-template";
import { validateDescription } from "@/lib/etsy/limits";
import { brandLabel, registerCatalogModels } from "@/lib/brand-catalog/catalog";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { EMPTY_MEDIA_STATE, type ProfileMediaState } from "@/lib/profile-media/types";

export type ProfileFormOptions = {
  shippingProfiles: Option[];
  returnPolicies: Option[];
  productionPartners: Option[];
  readinessStates: Option[];
  taxonomy: TaxonomyOption[];
  /** Etsy'den secenekler alinamadiysa (bagli degil / hata) mesaj */
  error: string | null;
};

type Values = {
  name: string;
  isActive: boolean;
  titleTemplate: string;
  description: string;
  price: string;
  quantity: string;
  notes: string;
  /** Marka katalogu modeli ("" = yok) */
  catalogStyle: string;
  /** Genel varyasyonlar (1-3), fiyat kipi ve kombinasyon ayarlari */
  form: VarForm;
  taxonomyId: number | null;
  shippingProfileId: string;
  returnPolicyId: string;
  readinessStateId: string;
  productionPartnerIds: string[];
  materials: string[];
  whoMade: WhoMade;
  whenMade: WhenMade;
  isDigital: boolean;
  isSupply: boolean;
  tags: string[];
  styles: string[];
  itemWeight: string;
  itemWeightUnit: WeightUnit | "";
  itemLength: string;
  itemWidth: string;
  itemHeight: string;
  itemDimensionsUnit: DimensionUnit | "";
  shouldAutoRenew: boolean;
  isTaxable: boolean;
  attributes: ListingAttribute[];
  personalization: PersonalizationState;
  baseCost: string;
  buyerShipping: string;
};

function numStr(n: number | null): string {
  return n == null ? "" : String(n);
}

function initialValues(p: ProfileDTO | null): Values {
  const form: VarForm = p ? formFromModel(p.variationModel, resolvePriceMode(p.variationModel, baseOf(dollars(p.price), dollars(p.baseCostCents)))) : initialForm();
  const pers = p?.personalization;
  return {
    name: p?.name ?? "",
    isActive: p?.isActive ?? true,
    titleTemplate: p?.titleTemplate ?? "",
    description: p?.description ?? "",
    price: p ? dollars(p.price) : "",
    quantity: String(p?.quantity ?? 999),
    notes: p?.notes ?? "",
    catalogStyle: p?.catalogStyle ?? "",
    form,
    taxonomyId: p?.taxonomyId ?? null,
    shippingProfileId: p?.shippingProfileId ?? "",
    returnPolicyId: p?.returnPolicyId ?? "",
    readinessStateId: p?.readinessStateId ?? "",
    productionPartnerIds: p?.productionPartnerIds ?? [],
    materials: p?.materials ?? [],
    whoMade: p?.whoMade ?? "i_did",
    whenMade: p?.whenMade ?? "made_to_order",
    isDigital: p?.isDigital ?? false,
    isSupply: p?.isSupply ?? false,
    tags: p?.tags ?? [],
    styles: p?.styles ?? [],
    itemWeight: numStr(p?.itemWeight ?? null),
    itemWeightUnit: p?.itemWeightUnit ?? "",
    itemLength: numStr(p?.itemLength ?? null),
    itemWidth: numStr(p?.itemWidth ?? null),
    itemHeight: numStr(p?.itemHeight ?? null),
    itemDimensionsUnit: p?.itemDimensionsUnit ?? "",
    shouldAutoRenew: p?.shouldAutoRenew ?? true,
    isTaxable: p?.isTaxable ?? true,
    attributes: p?.attributes ?? [],
    personalization: {
      enabled: pers?.enabled ?? false,
      required: pers?.required ?? false,
      instructions: pers?.instructions ?? "",
      charLimit: String(pers?.charLimit ?? DEFAULT_TEXT_CHAR_LIMIT),
      questions: (pers?.questions ?? []).map((q) => ({ ...q, key: nextKey() })),
    },
    baseCost: dollars(p?.baseCostCents ?? null),
    buyerShipping: dollars(p?.buyerShippingCents ?? null),
  };
}

function toInput(v: Values): ProfileInput {
  const qty = num(v.quantity);
  const unit = <T extends string>(x: T | ""): T | null => (x === "" ? null : x);
  return {
    name: v.name,
    isActive: v.isActive,
    titleTemplate: v.titleTemplate,
    description: v.description,
    price: num(v.price) as number,
    quantity: qty ?? 999,
    // Genel varyasyonlar (eski beden/renk alanlari gonderilmez; sunucu bunlari genel modelden turetir)
    variations: formToInput(v.form),
    taxonomyId: v.taxonomyId,
    shippingProfileId: v.shippingProfileId.trim() || null,
    returnPolicyId: v.returnPolicyId.trim() || null,
    readinessStateId: v.readinessStateId.trim() || null,
    productionPartnerIds: v.productionPartnerIds,
    materials: v.materials,
    whoMade: v.whoMade,
    whenMade: v.whenMade,
    isDigital: v.isDigital,
    isSupply: v.isSupply,
    tags: v.tags,
    styles: v.styles,
    itemWeight: num(v.itemWeight),
    itemWeightUnit: unit(v.itemWeightUnit),
    itemLength: num(v.itemLength),
    itemWidth: num(v.itemWidth),
    itemHeight: num(v.itemHeight),
    itemDimensionsUnit: unit(v.itemDimensionsUnit),
    shouldAutoRenew: v.shouldAutoRenew,
    isTaxable: v.isTaxable,
    attributes: v.attributes,
    personalization: {
      enabled: v.personalization.enabled,
      required: v.personalization.required,
      instructions: v.personalization.instructions,
      charLimit: num(v.personalization.charLimit) as number,
      questions: v.personalization.questions.map((q) => ({
        type: q.type,
        text: q.text,
        instructions: q.instructions,
        required: q.required,
        maxChars: q.maxChars,
        maxFiles: q.maxFiles,
        options: q.options,
      })),
    },
    baseCost: num(v.baseCost),
    buyerShipping: num(v.buyerShipping),
    notes: v.notes.trim() || null,
    catalogStyle: v.catalogStyle || null,
  };
}

const TRANSLATED_WHEN_MADE = ["made_to_order", "before_2007", "before_1700"] as const;

// --- Form ------------------------------------------------------------------------

/** Bağlantı verilmeyen (yeni) profil için sabit boş dizi; her çizimde yeni [] sonsuz döngü yapar. */
const NO_LINKS: ProfileLinkDTO[] = [];

export function ProfileForm({
  profile,
  options,
  feeConfig,
  defaults,
  media: initialMedia = null,
  driveConnected = false,
  linkedCount = 0,
  library = null,
  mockupLinks: initialLinks = NO_LINKS,
  linkedListings = null,
  translations = null,
  catalogModels = [],
  modelMedia = [],
  chartModels = [],
  storeName = "",
}: {
  /** Bagli katalog modellerinin gorselleri (Medya > Sabit fotograflar altinda) */
  modelMedia?: ProfileModelMedia[];
  chartModels?: ProfileChartModel[];
  storeName?: string;
  /** Katalog modelleri (Bos urun modeli secimi ve {size_chart} gibi kodlarin onizlemesi) */
  catalogModels?: CatalogStyle[];
  /** Profile bagli ilan sayisi (kayitli profil icin) */
  linkedCount?: number;
  /** Bos mockup kutuphanesi (eslestirme sekmesi icin; kayitli profil) */
  library?: LibraryState | null;
  /** Profilin kutuphane baglantilari */
  mockupLinks?: ProfileLinkDTO[];
  /** "Bagli ilanlar" penceresinin icerigi (sunucu sayfasindan; kayitli profil) */
  linkedListings?: ReactNode;
  /** Dil sablonlari (ceviriler) bolumu; Urun adiminda aciklamanin altinda gosterilir */
  translations?: ReactNode;
  profile: ProfileDTO | null;
  /** Profil medyasi (kayitli profil icin); yeni profilde null */
  media?: ProfileMediaState | null;
  driveConnected?: boolean;
  options: ProfileFormOptions;
  feeConfig: Required<EtsyFeeConfig>;
  /** Ayarlar'daki varsayilanlar (hazirlik listesinde bos alanlarin yerine gecer) */
  defaults: ReadinessDefaults;
}) {
  // Sablon onizlemesi (findStyle) icin katalog modelleri istemci kaydina yuklenir
  registerCatalogModels(catalogModels);
  const t = useT();
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initialValues(profile));
  // Kayitli profil acilirken kurallara uymayan veri hemen kirmizi gorunur; yeni profilde ilk kayit denemesine kadar sessiz.
  const [showErrors, setShowErrors] = useState(profile != null);
  const [summary, setSummary] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [taxOpen, setTaxOpen] = useState(false);
  const [step, setStep] = useState<ProfileStepId>("urun");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [linkedOpen, setLinkedOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const stepsRootRef = useRef<HTMLDivElement>(null);
  const [attrState, setAttrState] = useState<AttributeLoadState>({ status: "idle" });
  const [media, setMedia] = useState<ProfileMediaState>(initialMedia ?? EMPTY_MEDIA_STATE);
  // Senkron/yenileme sonrasi sunucudan yeni medya gelirse state'i tazele (medya degisiklikleri aninda kaydedilir)
  const [seenMedia, setSeenMedia] = useState(initialMedia);
  if (initialMedia !== seenMedia) {
    setSeenMedia(initialMedia);
    if (initialMedia) setMedia(initialMedia);
  }
  // Kutuphane baglantilari (aninda kaydedilir); sunucudan yeni veri gelirse state'i tazele
  const [links, setLinks] = useState<ProfileLinkDTO[]>(initialLinks);
  const [seenLinks, setSeenLinks] = useState(initialLinks);
  if (initialLinks !== seenLinks) {
    setSeenLinks(initialLinks);
    setLinks(initialLinks);
  }
  // Profil -> ilan yayilimi: kayit onizlemesi (dialog) ve kayitli profille ilanlar arasindaki fark (afis)
  const [savePreview, setSavePreview] = useState<PropagationPreview | null>(null);
  const [dialog, setDialog] = useState<"save" | "apply" | null>(null);
  const [diffPreview, setDiffPreview] = useState<PropagationPreview | null>(null);
  const [applying, setApplying] = useBusyState(false);

  const profileId = profile?.id ?? null;
  const mediaKey = JSON.stringify([
    media.fixedPhotosPosition,
    media.photos.map((p) => [p.id, p.status, p.rank]),
    media.video ? [media.video.id, media.video.status] : null,
  ]);
  useEffect(() => {
    if (!profileId || linkedCount === 0) return;
    let alive = true;
    void previewProfileDiffAction(profileId).then((res) => {
      if (alive && res.ok) setDiffPreview(res.preview);
    });
    return () => {
      alive = false;
    };
  }, [profileId, linkedCount, mediaKey]);

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  /** Varyasyon formunu isleviysel gunceller (kombinasyon/fiyat ayarlari ayni anda tutarli kalir). */
  const setVarForm = (fn: (f: VarForm) => VarForm) => setValues((prev) => ({ ...prev, form: fn(prev.form) }));

  const { goTo } = useStepNavigation({
    active: step,
    onActive: setStep,
    onPanel: (panel) => {
      if (panel === "linked") setLinkedOpen(true);
      else setReadinessOpen(true);
    },
    rootRef: stepsRootRef,
  });

  const errors = useMemo<Record<string, string>>(() => {
    if (!showErrors) return {};
    const parsed = profileInputSchema.safeParse(toInput(values));
    if (parsed.success) return {};
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join(".");
      const top = String(issue.path[0] ?? "");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      if (!fieldErrors[top]) fieldErrors[top] = issue.message;
    }
    return fieldErrors;
  }, [values, showErrors]);

  const connected = options.error === null;
  const stats = useMemo(() => comboStats(values.form), [values.form]);
  const overLimit = stats.limitError !== null;

  const taxonomyPath =
    values.taxonomyId == null
      ? null
      : (options.taxonomy.find((t) => t.id === values.taxonomyId)?.path ?? `#${values.taxonomyId}`);
  const effectiveTaxonomyId = values.taxonomyId ?? defaults.taxonomyId;
  const effectiveTaxonomyLabel =
    effectiveTaxonomyId == null
      ? null
      : (options.taxonomy.find((t) => t.id === effectiveTaxonomyId)?.path ?? `#${effectiveTaxonomyId}`);

  // --- Kategori ozellikleri (Etsy'den okunur)
  async function loadAttributes(taxonomyId: number | null) {
    if (taxonomyId == null || !connected) return;
    setAttrState({ status: "loading" });
    const res = await loadTaxonomyPropertiesAction(taxonomyId);
    setAttrState(res.ok ? { status: "ok", properties: res.properties } : { status: "error", message: res.error });
  }

  function togglePartner(id: string, checked: boolean) {
    set(
      "productionPartnerIds",
      checked ? [...new Set([...values.productionPartnerIds, id])] : values.productionPartnerIds.filter((p) => p !== id),
    );
  }

  // --- Aciklama sablonu onizlemesi: ornek degerlerle (baslik/SKU/bolum/tasarim sayisi) ve profilin etkin kombinasyonlariyla
  // Açıklama kutusu ile önizleme aynı yükseklikte; biri boyutlanınca diğeri de değişir.
  const { height: descHeight, syncRef: descSyncRef } = useSyncedHeight(480);
  const descriptionPreview = useMemo(() => {
    const data = templatePreviewData(values.form, baseOf(values.price, values.baseCost), "Sample Title");
    const ctx = buildTemplateContext(data, { skuCode: "ABC-0001", sectionName: "Halloween", designCount: 3, catalogStyle: values.catalogStyle || null }, templateAxisNames(values.form));
    const r = resolveTemplate(values.description, ctx);
    const limit = values.description.trim() ? validateDescription(r.text) : null;
    return { text: r.text, errors: limit ? [limit] : [], warnings: r.unknown.map(unknownCodeWarning) };
  }, [values]);

  // --- Etsy'ye hazirlik (canli)
  const readiness = useMemo(() => {
    const baseP = centsOf(values.price);
    const model = formToModel(values.form);
    const counts = model.variations.map((v) => v.values.length);
    const prices = effectivePrices(model, baseOf(values.price, values.baseCost));
    const colors = colorValuesOf(values.form);
    const missing =
      attrState.status === "ok"
        ? attrState.properties
            .filter((p) => p.required && !values.attributes.some((a) => a.propertyId === p.propertyId))
            .map((p) => p.name)
        : null;
    return computeReadiness(
      {
        description: values.description,
        basePriceCents: baseP,
        taxonomyId: values.taxonomyId,
        shippingProfileId: values.shippingProfileId,
        returnPolicyId: values.returnPolicyId,
        readinessStateId: values.readinessStateId,
        isDigital: values.isDigital,
        sizeCount: counts[0] ?? 0,
        colorCount: counts[1] ?? 0,
        variationCounts: counts,
        productCap: modelProductCap(model),
        cellPricesCents: prices,
        personalization: toInput(values).personalization ?? {},
        tagCount: values.tags.length,
        missingRequiredAttributes: missing,
        media: profile
          ? {
              colors: colors.map((c) => c.value),
              mockups: media.mockups.filter((m) => m.status === "uploaded").map((m) => ({ colorValue: m.colorValue, printAreaCount: m.printAreas.length })),
              photoCount: media.photos.filter((p) => p.status === "uploaded").length,
              hasVideo: media.video?.status === "uploaded",
              videoDurationSec: media.video?.status === "uploaded" ? media.video.durationSec : null,
            }
          : undefined,
      },
      defaults,
    );
  }, [values, defaults, attrState, media, profile]);

  function submit() {
    if (pending) return;
    setShowErrors(true);
    const parsed = profileInputSchema.safeParse(toInput(values));
    if (!parsed.success) {
      const messages: string[] = [];
      for (const issue of parsed.error.issues) {
        if (!messages.includes(issue.message)) messages.push(issue.message);
      }
      setSummary(messages);
      // Hatali ilk adima gec (adim sirasi: PROFILE_STEPS)
      const counts: Partial<Record<ProfileStepId, number>> = {};
      for (const issue of parsed.error.issues) {
        const hit = stepForErrorKey(String(issue.path[0] ?? ""));
        counts[hit] = (counts[hit] ?? 0) + 1;
      }
      const firstStep = firstErrorStep(counts);
      if (firstStep) goTo(firstStep);
      toast.error(t("profiles.editor.toastFix"));
      return;
    }
    setSummary([]);
    startTransition(async () => {
      // Bagli ilan varsa once neyin degisecegi onizlenir.
      if (profile && linkedCount > 0) {
        const prev = await previewProfileSaveAction(profile.id, toInput(values));
        if (prev.ok && (prev.preview.summary.affected > 0 || prev.preview.summary.lockedSkipped > 0 || prev.preview.summary.blocked > 0)) {
          setSavePreview(prev.preview);
          setDialog("save");
          return;
        }
      }
      await save(false);
    });
  }

  function savedMessage(r: ApplyResult | undefined): string {
    if (!r) return t("profiles.editor.saved");
    return r.lockedSkipped > 0
      ? t("profiles.editor.savedPropagatedSkipped", { updated: r.updated, skipped: r.lockedSkipped })
      : t("profiles.editor.savedPropagated", { updated: r.updated });
  }

  /** Profili kaydeder; propagate ise bagli ilanlara da uygular. Hata olursa false doner. */
  async function save(propagate: boolean): Promise<boolean> {
    const input = toInput(values);
    if (!profile) {
      const created = await createProfileAction(input);
      if (!created.ok) {
        toast.error(created.error);
        return false;
      }
      toast.success(t("profiles.editor.saved"));
      router.push(`/profiles/${created.id}`);
      return true;
    }
    const res = await updateProfileAction(profile.id, input, { propagate });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(savedMessage(res.propagated));
    router.refresh();
    return true;
  }

  async function confirmSave(propagate: boolean) {
    setApplying(true);
    try {
      if (await save(propagate)) setDialog(null);
    } finally {
      setApplying(false);
    }
  }

  async function applyDiff() {
    if (!profile) return;
    setApplying(true);
    try {
      const res = await applyProfilePropagationAction(profile.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const r = res.result;
      toast.success(
        r.lockedSkipped > 0
          ? t("profiles.editor.appliedSkipped", { updated: r.updated, skipped: r.lockedSkipped })
          : t("profiles.editor.applied", { updated: r.updated }),
      );
      setDialog(null);
      setDiffPreview(null);
      router.refresh();
    } finally {
      setApplying(false);
    }
  }

  const errorCounts = useMemo(() => errorCountsByStep(errors), [errors]);
  const advancedError = hasAdvancedError(errors);
  const stepIndex = PROFILE_STEPS.indexOf(step);
  const stepDefs = PROFILE_STEPS.map((id) => ({ id, label: t(`profiles.editor.steps.${id}`), errorCount: errorCounts[id] }));

  const whoMadeItems: Option[] = WHO_MADE.map((v) => ({ value: v, label: t(`profiles.editor.etsy.whoMadeOptions.${v}`) }));
  const whenMadeItems: Option[] = WHEN_MADE.map((v) => ({
    value: v,
    label: (TRANSLATED_WHEN_MADE as readonly string[]).includes(v) ? t(`profiles.editor.etsy.whenMadeOptions.${v as (typeof TRANSLATED_WHEN_MADE)[number]}`) : whenMadeLabel(v),
  }));
  const weightItems: Option[] = [{ value: NONE, label: t("profiles.editor.etsy.unitNone") }, ...WEIGHT_UNITS.map((u) => ({ value: u, label: u }))];
  const dimItems: Option[] = [{ value: NONE, label: t("profiles.editor.etsy.unitNone") }, ...DIMENSION_UNITS.map((u) => ({ value: u, label: u }))];

  const title = profile ? values.name.trim() || t("profiles.editor.editTitle") : t("profiles.editor.newTitle");

  function jumpReadiness(key: string) {
    const target = readinessTarget(key);
    goTo(target.step, target.anchor);
  }

  const panel = (id: ProfileStepId, children: ReactNode) => (
    <div
      key={id}
      role="tabpanel"
      id={`step-panel-${id}`}
      aria-labelledby={`step-tab-${id}`}
      data-step={id}
      hidden={id !== step}
      className="min-w-0 space-y-6 [&_[id]]:scroll-mt-28"
    >
      {children}
    </div>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/profiles" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3.5" /> {t("profiles.editor.back")}
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight" data-testid="profile-title">
            {title}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {profile && (
            <Button type="button" variant="outline" size="sm" onClick={() => setLinkedOpen(true)} data-testid="linked-open">
              {t(linkedCount === 1 ? "profiles.editor.linkedOne" : "profiles.editor.linkedMany", { count: linkedCount })}
            </Button>
          )}
          <Button type="submit" busy={pending} disabled={pending || overLimit}>
            <Save /> {pending ? t("profiles.editor.saving") : t("profiles.editor.save")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label={t("profiles.editor.more")} />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {profile && (
                <DropdownMenuItem onClick={() => setCopyOpen(true)}>
                  <Copy /> {t("profiles.editor.copy")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem render={<a href="/api/profiles/export" download />}>
                <Download /> {t("profiles.editor.exportAll")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {diffPreview && diffPreview.summary.affected > 0 && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm"
          data-testid="propagation-banner"
        >
          <RefreshCw className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1">{t("profiles.editor.diffBanner", { count: diffPreview.summary.affected })}</p>
          <Button type="button" size="sm" onClick={() => setDialog("apply")}>
            {t("profiles.editor.diffAction")}
          </Button>
        </div>
      )}

      {summary.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-medium">{t("profiles.editor.summaryTitle")}</p>
          <ul className="mt-1 list-disc pl-5">
            {summary.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <ReadinessPanel
          items={readiness}
          open={readinessOpen}
          onOpenChange={setReadinessOpen}
          onJump={jumpReadiness}
          className="xl:sticky xl:top-20 xl:col-start-2 xl:row-start-1 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto"
        />

        <div ref={stepsRootRef} className="min-w-0 scroll-mt-14 space-y-4 xl:col-start-1 xl:row-start-1">
          <div>
            <ProfileStepper steps={stepDefs} active={step} onSelect={(id) => goTo(id)} />
            <p className="mt-1.5 px-1 text-sm font-medium sm:hidden" aria-hidden>
              {stepIndex + 1}/{PROFILE_STEPS.length} · {stepDefs[stepIndex].label}
            </p>
          </div>

          {panel(
            "urun",
            <>
              <Section title={t("profiles.editor.product.title")} description={t("profiles.editor.product.description")}>
                <div className="space-y-1.5 md:max-w-md">
                  <Label htmlFor="name">{t("profiles.editor.product.name")}</Label>
                  <Input
                    id="name"
                    value={values.name}
                    maxLength={80}
                    placeholder={t("profiles.editor.product.namePlaceholder")}
                    aria-invalid={errors.name ? true : undefined}
                    onChange={(e) => set("name", e.target.value)}
                  />
                  <FieldError message={errors.name} />
                </div>

                <div className="space-y-1.5 md:max-w-md">
                  <Label htmlFor="catalogStyle">{t("brand.editor.label")}</Label>
                  <SimpleSelect
                    id="catalogStyle"
                    value={values.catalogStyle || NONE}
                    onChange={(v) => set("catalogStyle", v === NONE ? "" : v)}
                    items={[{ value: NONE, label: t("brand.editor.none") }, ...catalogModels.map((s) => ({ value: s.key, label: `${s.category} · ${brandLabel(s)}${s.style ? ` – ${s.name}` : ""}` }))]}
                  />
                  <p className="text-xs text-muted-foreground">{t("brand.editor.hint")}</p>
                </div>

                {/* Not, stok ve aktiflik üstte */}
                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem_auto]">
                  <div className="space-y-1.5">
                    <Label htmlFor="notes">{t("profiles.editor.product.notes")}</Label>
                    <Textarea
                      id="notes"
                      className="min-h-9"
                      value={values.notes}
                      onChange={(e) => set("notes", e.target.value)}
                      placeholder={t("profiles.editor.product.notesPlaceholder")}
                    />
                    <FieldError message={errors.notes} />
                  </div>
                  {/* Fiyat yalnizca "Variations & price" adiminda duzenlenir. */}
                  <div className="space-y-1.5">
                    <Label htmlFor="quantity">{t("profiles.editor.product.quantity", { min: QUANTITY_MIN, max: QUANTITY_MAX })}</Label>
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
                    <Label>{t("profiles.editor.product.status")}</Label>
                    <label className="flex h-9 items-center gap-2 text-sm">
                      <Switch checked={values.isActive} onCheckedChange={(c) => set("isActive", c)} />
                      {t("profiles.editor.product.active")}
                    </label>
                  </div>
                </div>

                <Label htmlFor="titleTemplate">Draft title template</Label>
                <Input id="titleTemplate" maxLength={140} value={values.titleTemplate} onChange={(event) => set("titleTemplate", event.target.value)} />
                <FieldError message={errors.titleTemplate} />
                <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  <span>Leave the title blank to use the SKU. Use {"{sku}"} to insert it into a title.</span>
                </p>

                {/* Geniş ekranda açıklama ve önizleme yan yana, dar ekranda alt alta */}
                {/* İkisi aynı yükseklikte; herhangi birinin sağ alt tutamağından boyutlandırılır, diğeri de değişir. */}
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex h-5 items-center justify-between">
                      <Label htmlFor="description">{t("profiles.editor.product.descriptionLabel")}</Label>
                      <span className={cn("text-xs tabular-nums", values.description.length > 13000 ? "text-destructive" : "text-muted-foreground")}>
                        {values.description.length}/13000
                      </span>
                    </div>
                    <Textarea
                      id="description"
                      ref={descSyncRef}
                      className="min-h-0 resize-y overflow-auto [field-sizing:fixed]"
                      style={{ height: descHeight }}
                      value={values.description}
                      aria-invalid={errors.description ? true : undefined}
                      onChange={(e) => set("description", e.target.value)}
                      placeholder={t("profiles.editor.product.descriptionPlaceholder")}
                    />
                    <p className="text-xs text-muted-foreground">{t("profiles.editor.product.codesHint")}</p>
                    <TemplateCodeChips targetId="description" value={values.description} onChange={(v) => set("description", v)} />
                    <FieldError message={errors.description} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex h-5 items-center">
                      <Label>{t("profiles.editor.product.preview")}</Label>
                    </div>
                    <TemplatePreview
                      label={t("profiles.editor.product.previewLabel")}
                      text={values.description.trim() ? descriptionPreview.text : t("profiles.editor.product.previewEmpty")}
                      errors={values.description.trim() ? descriptionPreview.errors : []}
                      warnings={values.description.trim() ? descriptionPreview.warnings : []}
                      testId="description-preview"
                      height={descHeight}
                      boxRef={descSyncRef}
                    />
                  </div>
                </div>
              </Section>

              {translations}

              <Section id="ek-alanlar" title={t("profiles.editor.product.tagsTitle")} description={t("profiles.editor.product.tagsDescription")}>
                <div className="space-y-1.5">
                  <Label htmlFor="tags">{t("profiles.editor.product.tags")}</Label>
                  <TagInput
                    id="tags"
                    value={values.tags}
                    onChange={(next) => set("tags", next)}
                    max={MAX_TAGS}
                    noun={t("profiles.editor.product.tagNoun")}
                    validate={validateTag}
                    placeholder={t("profiles.editor.product.tagsPlaceholder")}
                    error={errors.tags}
                  />
                  <p className="text-xs text-muted-foreground">{t("profiles.editor.product.tagsHelp", { max: MAX_TAGS })}</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="styles">{t("profiles.editor.product.styles")}</Label>
                  <TagInput
                    id="styles"
                    value={values.styles}
                    onChange={(next) => set("styles", next)}
                    max={MAX_STYLES}
                    maxLength={MAX_STYLE_LENGTH}
                    validate={validateStyle}
                    noun={t("profiles.editor.product.styleNoun")}
                    placeholder={t("profiles.editor.product.stylesPlaceholder")}
                    error={errors.styles}
                  />
                </div>
              </Section>
            </>,
          )}

          {panel(
            "varyasyon",
            <VariationsCard
              form={values.form}
              onForm={setVarForm}
              errors={errors}
              pricing={{
                basePrice: values.price,
                baseCost: values.baseCost,
                buyerShipping: values.buyerShipping,
                onBasePrice: (v) => set("price", v),
                onBaseCost: (v) => set("baseCost", v),
                onBuyerShipping: (v) => set("buyerShipping", v),
                feeConfig,
                errors: { price: errors.price, baseCost: errors.baseCost, buyerShipping: errors.buyerShipping },
              }}
            />,
          )}

          {panel(
            "etsy",
            <>
              {!connected && (
                <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  {t("profiles.editor.etsy.notConnected", { error: options.error ?? "" })}
                </p>
              )}

              <Section id="kategori" title={t("profiles.editor.etsy.categoryTitle")} description={t("profiles.editor.etsy.categoryDescription")}>
                <div className="space-y-2">
                  <Label>{t("profiles.editor.etsy.category")}</Label>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{taxonomyPath ?? t("profiles.editor.etsy.categoryNone")}</span>
                    {values.taxonomyId != null && (
                      <Button type="button" variant="link" size="xs" onClick={() => set("taxonomyId", null)}>
                        {t("profiles.editor.etsy.clear")}
                      </Button>
                    )}
                  </div>
                  {connected && options.taxonomy.length > 0 ? (
                    <>
                      <Button type="button" variant="outline" size="sm" onClick={() => setTaxOpen(true)}>
                        <Search /> {t("profiles.editor.etsy.pickCategory")}
                      </Button>
                      <TaxonomyDialog
                        open={taxOpen}
                        onOpenChange={setTaxOpen}
                        options={options.taxonomy}
                        onPick={(id) => {
                          set("taxonomyId", id);
                          setTaxOpen(false);
                          void loadAttributes(id);
                        }}
                      />
                    </>
                  ) : (
                    <Input
                      aria-label={t("profiles.editor.etsy.categoryIdAria")}
                      className="md:max-w-xs"
                      inputMode="numeric"
                      placeholder={t("profiles.editor.etsy.categoryIdPlaceholder")}
                      value={values.taxonomyId == null ? "" : String(values.taxonomyId)}
                      onChange={(e) => {
                        const n = Number(e.target.value.trim());
                        set("taxonomyId", e.target.value.trim() !== "" && Number.isInteger(n) && n > 0 ? n : null);
                      }}
                    />
                  )}
                  <FieldError message={errors.taxonomyId} />
                </div>

                <div id="ozellikler" className="space-y-3 border-t pt-5">
                  <div>
                    <h3 className="font-medium">{t("profiles.editor.etsy.attributesTitle")}</h3>
                    <p className="text-sm text-muted-foreground">{t("profiles.editor.etsy.attributesDescription")}</p>
                  </div>
                  <AttributesEditor
                    taxonomyLabel={effectiveTaxonomyLabel}
                    state={attrState}
                    value={values.attributes}
                    onChange={(next) => set("attributes", next)}
                    onReload={() => void loadAttributes(effectiveTaxonomyId)}
                    canLoad={connected && effectiveTaxonomyId != null}
                  />
                  <FieldError message={errors.attributes} />
                </div>
              </Section>

              <Section id="etsy-ayarlari" title={t("profiles.editor.etsy.settingsTitle")} description={t("profiles.editor.etsy.settingsDescription")}>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="shipping">{t("profiles.editor.etsy.shipping")}</Label>
                    {connected ? (
                      <OptionSelect id="shipping" value={values.shippingProfileId} onChange={(v) => set("shippingProfileId", v)} items={options.shippingProfiles} placeholder={t("profiles.editor.etsy.shippingPlaceholder")} noneLabel={t("profiles.editor.etsy.useDefault")} />
                    ) : (
                      <Input id="shipping" inputMode="numeric" placeholder={t("profiles.editor.etsy.shippingId")} value={values.shippingProfileId} onChange={(e) => set("shippingProfileId", e.target.value.trim())} />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="return">{t("profiles.editor.etsy.returns")}</Label>
                    {connected ? (
                      <OptionSelect id="return" value={values.returnPolicyId} onChange={(v) => set("returnPolicyId", v)} items={options.returnPolicies} placeholder={t("profiles.editor.etsy.returnsPlaceholder")} noneLabel={t("profiles.editor.etsy.useDefault")} />
                    ) : (
                      <Input id="return" inputMode="numeric" placeholder={t("profiles.editor.etsy.returnsId")} value={values.returnPolicyId} onChange={(e) => set("returnPolicyId", e.target.value.trim())} />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="readiness">{t("profiles.editor.etsy.processing")}</Label>
                    {connected ? (
                      <OptionSelect id="readiness" value={values.readinessStateId} onChange={(v) => set("readinessStateId", v)} items={options.readinessStates} placeholder={t("profiles.editor.etsy.processingPlaceholder")} noneLabel={t("profiles.editor.etsy.useDefault")} />
                    ) : (
                      <Input id="readiness" inputMode="numeric" placeholder={t("profiles.editor.etsy.processingId")} value={values.readinessStateId} onChange={(e) => set("readinessStateId", e.target.value.trim())} />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="type">{t("profiles.editor.etsy.productType")}</Label>
                    <SimpleSelect
                      id="type"
                      value={values.isDigital ? "download" : "physical"}
                      onChange={(v) => set("isDigital", v === "download")}
                      items={[
                        { value: "physical", label: t("profiles.editor.etsy.physical") },
                        { value: "download", label: t("profiles.editor.etsy.download") },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="whomade">{t("profiles.editor.etsy.whoMade")}</Label>
                    <SimpleSelect id="whomade" value={values.whoMade} onChange={(v) => set("whoMade", v as WhoMade)} items={whoMadeItems} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="whenmade">{t("profiles.editor.etsy.whenMade")}</Label>
                    <SimpleSelect id="whenmade" value={values.whenMade} onChange={(v) => set("whenMade", v as WhenMade)} items={whenMadeItems} />
                    <FieldError message={errors.whenMade} />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="materials">{t("profiles.editor.etsy.materials")}</Label>
                  <TagInput
                    id="materials"
                    value={values.materials}
                    onChange={(next) => set("materials", next)}
                    max={MAX_MATERIALS}
                    maxLength={MATERIAL_MAX}
                    validate={validateMaterial}
                    noun={t("profiles.editor.etsy.materialNoun")}
                    placeholder={t("profiles.editor.etsy.materialsPlaceholder")}
                    error={errors.materials}
                  />
                </div>
              </Section>

              <Section id="kisisellestirme" title={t("profiles.editor.etsy.personalizationTitle")} description={t("profiles.editor.etsy.personalizationDescription")}>
                <PersonalizationEditor
                  value={values.personalization}
                  onChange={(next) => set("personalization", next)}
                  newKey={nextKey}
                  error={errors.personalization}
                />
              </Section>

              <CollapsiblePanel
                id="gelismis"
                title={t("profiles.editor.etsy.advanced")}
                summary={t("profiles.editor.etsy.advancedHint")}
                open={advancedOpen || advancedError}
                onToggle={() => setAdvancedOpen((o) => !o)}
                hasError={advancedError}
                errorLabel={t("profiles.editor.etsy.advancedHasErrors")}
              >
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={values.isSupply} onCheckedChange={(c) => set("isSupply", c)} />
                  {t("profiles.editor.etsy.supply")}
                </label>

                <div className="space-y-2">
                  <Label>{t("profiles.editor.etsy.partners")}</Label>
                  {connected && options.productionPartners.length > 0 ? (
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                      {options.productionPartners.map((p) => (
                        <label key={p.value} className="flex items-center gap-2 text-sm">
                          <Checkbox checked={values.productionPartnerIds.includes(p.value)} onCheckedChange={(c) => togglePartner(p.value, c === true)} />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <ListTable value={values.productionPartnerIds} onChange={(v) => set("productionPartnerIds", v)} max={20} maxLength={20} placeholder={t("profiles.editor.etsy.partnersPlaceholder")} />
                  )}
                  <FieldError message={errors.productionPartnerIds} />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="itemWeight">{t("profiles.editor.etsy.weight")}</Label>
                    <div className="flex gap-2">
                      <Input id="itemWeight" inputMode="decimal" value={values.itemWeight} onChange={(e) => set("itemWeight", e.target.value)} aria-invalid={errors.itemWeight ? true : undefined} />
                      <SimpleSelect
                        className="w-28"
                        value={values.itemWeightUnit === "" ? NONE : values.itemWeightUnit}
                        onChange={(v) => set("itemWeightUnit", v === NONE ? "" : (v as WeightUnit))}
                        items={weightItems}
                      />
                    </div>
                    <FieldError message={errors.itemWeight ?? errors.itemWeightUnit} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("profiles.editor.etsy.dimensions")}</Label>
                    <div className="flex gap-2">
                      <Input aria-label={t("profiles.editor.etsy.length")} inputMode="decimal" placeholder={t("profiles.editor.etsy.lengthShort")} value={values.itemLength} onChange={(e) => set("itemLength", e.target.value)} />
                      <Input aria-label={t("profiles.editor.etsy.width")} inputMode="decimal" placeholder={t("profiles.editor.etsy.widthShort")} value={values.itemWidth} onChange={(e) => set("itemWidth", e.target.value)} />
                      <Input aria-label={t("profiles.editor.etsy.height")} inputMode="decimal" placeholder={t("profiles.editor.etsy.heightShort")} value={values.itemHeight} onChange={(e) => set("itemHeight", e.target.value)} />
                      <SimpleSelect
                        className="w-28"
                        value={values.itemDimensionsUnit === "" ? NONE : values.itemDimensionsUnit}
                        onChange={(v) => set("itemDimensionsUnit", v === NONE ? "" : (v as DimensionUnit))}
                        items={dimItems}
                      />
                    </div>
                    <FieldError message={errors.itemLength ?? errors.itemDimensionsUnit} />
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-8 gap-y-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={values.shouldAutoRenew} onCheckedChange={(c) => set("shouldAutoRenew", c)} />
                    {t("profiles.editor.etsy.autoRenew")}
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={values.isTaxable} onCheckedChange={(c) => set("isTaxable", c)} />
                    {t("profiles.editor.etsy.taxable")}
                  </label>
                </div>
              </CollapsiblePanel>
            </>,
          )}

          {panel(
            "medya",
            <>
              <MockupLinksSection profileId={profile?.id ?? null} library={library} links={links} onLinks={setLinks} colors={colorValuesOf(values.form)} />
              <MediaSection profileId={profile?.id ?? null} state={media} onChange={setMedia} driveConnected={driveConnected} modelMedia={modelMedia} chartModels={chartModels} storeName={storeName} />
            </>,
          )}
        </div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled={stepIndex <= 0} onClick={() => goTo(PROFILE_STEPS[stepIndex - 1])} data-testid="step-prev">
            <ChevronLeft /> {t("profiles.editor.prev")}
          </Button>
          <Button type="button" variant="outline" disabled={stepIndex >= PROFILE_STEPS.length - 1} onClick={() => goTo(PROFILE_STEPS[stepIndex + 1])} data-testid="step-next">
            {t("profiles.editor.next")} <ChevronRight />
          </Button>
        </div>
        {stats.limitError && (
          <p className="text-sm text-destructive" role="alert">
            {t("profiles.editor.limitBlocked", { error: stats.limitError })}
          </p>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Link href="/profiles" className={buttonVariants({ variant: "outline" })}>
            {t("profiles.editor.cancel")}
          </Link>
          <Button type="submit" busy={pending} disabled={pending || overLimit}>
            <Save /> {pending ? t("profiles.editor.saving") : t("profiles.editor.save")}
          </Button>
        </div>
      </div>

      <PropagationDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        preview={dialog === "save" ? savePreview : diffPreview}
        mode={dialog === "apply" ? "apply" : "save"}
        busy={applying}
        onApply={() => void (dialog === "apply" ? applyDiff() : confirmSave(true))}
        onSaveOnly={() => void confirmSave(false)}
      />

      {profile && (
        <>
          <Dialog open={linkedOpen} onOpenChange={setLinkedOpen}>
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>{t("profiles.editor.linkedTitle")}</DialogTitle>
                <DialogDescription>{t("profiles.editor.linkedDescription")}</DialogDescription>
              </DialogHeader>
              <div className="max-h-[60vh] overflow-y-auto">{linkedListings}</div>
            </DialogContent>
          </Dialog>
          <ProfileCopyDialog profileId={profile.id} profileName={profile.name} open={copyOpen} onClose={() => setCopyOpen(false)} openAfterCopy />
        </>
      )}
    </form>
  );
}
