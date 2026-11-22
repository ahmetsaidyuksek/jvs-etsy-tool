"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Info, RefreshCw, Save, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/listings/tag-input";
import { TaxonomyDialog } from "@/components/bulk/taxonomy-picker";
import { createProfileAction, loadTaxonomyPropertiesAction, updateProfileAction } from "@/app/(dashboard)/profiles/actions";
import {
  applyProfilePropagationAction,
  previewProfileDiffAction,
  previewProfileSaveAction,
} from "@/app/(dashboard)/profiles/propagate-actions";
import type { ApplyResult, PropagationPreview } from "@/lib/profiles/propagate-service";
import { PropagationDialog } from "./propagation-dialog";
import { WHO_MADE_LABELS, whenMadeLabel, type Option, type TaxonomyOption } from "@/lib/etsy/options";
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
import { computeReadiness, isReady, type ReadinessDefaults } from "@/lib/profiles/readiness";
import { errorCountsByTab, tabForErrorKey, type ProfileTabId } from "@/lib/profiles/error-tabs";
import { firstErrorTab } from "@/lib/section-tabs/resolve";
import { SectionTabs, type SectionTabDef } from "@/components/section-tabs";
import { profileInputSchema, type ProfileDTO, type ProfileInput } from "@/lib/profiles/types";
import { resolvePriceMode } from "@/lib/variations/combos";
import { modelProductCap } from "@/lib/variations/limits";
import { cn } from "@/lib/utils";
import { AttributesEditor, type AttributeLoadState } from "./attributes-editor";
import { FieldError, NONE, OptionSelect, Section, SimpleSelect, centsOf, dollars, nextKey, num, splitList } from "./form-parts";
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
import { MockupLinksSection } from "./mockup-links-section";
import { missingColors, type ProfileLinkDTO } from "@/lib/mockup-library/matching";
import type { LibraryState } from "@/lib/mockup-library/types";
import { ReadinessCard } from "./readiness-card";
import { TemplateCodeChips, TemplatePreview, useSyncedHeight } from "@/components/templates/template-help";
import { buildTemplateContext, resolveTemplate, unknownCodeWarning } from "@/lib/templates/listing-template";
import { validateDescription } from "@/lib/etsy/limits";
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
  description: string;
  price: string;
  quantity: string;
  notes: string;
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
    description: p?.description ?? "",
    price: p ? dollars(p.price) : "",
    quantity: String(p?.quantity ?? 999),
    notes: p?.notes ?? "",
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
  };
}

const PROFILE_TAB_ORDER: ProfileTabId[] = ["genel", "varyasyonlar", "kisisellestirme", "etsy", "ozellikler", "ek-alanlar", "gorseller"];

const WHEN_MADE_ITEMS: Option[] = WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabel(v) }));
const WEIGHT_ITEMS: Option[] = [{ value: NONE, label: "Seçilmedi" }, ...WEIGHT_UNITS.map((u) => ({ value: u, label: u }))];
const DIM_ITEMS: Option[] = [{ value: NONE, label: "Seçilmedi" }, ...DIMENSION_UNITS.map((u) => ({ value: u, label: u }))];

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
  extraTabs = [],
}: {
  /** Profile bagli ilan sayisi (kayitli profil icin) */
  linkedCount?: number;
  /** Bos mockup kutuphanesi (eslestirme sekmesi icin; kayitli profil) */
  library?: LibraryState | null;
  /** Profilin kutuphane baglantilari */
  mockupLinks?: ProfileLinkDTO[];
  /** Sekme cubuguna eklenen ek sekmeler (ör. Bagli ilanlar) */
  extraTabs?: SectionTabDef[];
  profile: ProfileDTO | null;
  /** Profil medyasi (kayitli profil icin); yeni profilde null */
  media?: ProfileMediaState | null;
  driveConnected?: boolean;
  options: ProfileFormOptions;
  feeConfig: Required<EtsyFeeConfig>;
  /** Ayarlar'daki varsayilanlar (hazirlik listesinde bos alanlarin yerine gecer) */
  defaults: ReadinessDefaults;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initialValues(profile));
  // Kayitli profil acilirken kurallara uymayan veri hemen kirmizi gorunur; yeni profilde ilk kayit denemesine kadar sessiz.
  const [showErrors, setShowErrors] = useState(profile != null);
  const [summary, setSummary] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [taxOpen, setTaxOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("genel");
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
  const [applying, setApplying] = useState(false);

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
    const ctx = buildTemplateContext(data, { skuCode: "ABC-0001", sectionName: "Halloween", designCount: 3 }, templateAxisNames(values.form));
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
    setShowErrors(true);
    const parsed = profileInputSchema.safeParse(toInput(values));
    if (!parsed.success) {
      const messages: string[] = [];
      for (const issue of parsed.error.issues) {
        if (!messages.includes(issue.message)) messages.push(issue.message);
      }
      setSummary(messages);
      // Hatali ilk sekmeye gec (sekme sirasi: PROFILE_TAB_ORDER)
      const counts: Partial<Record<ProfileTabId, number>> = {};
      for (const issue of parsed.error.issues) {
        const tab = tabForErrorKey(String(issue.path[0] ?? ""));
        counts[tab] = (counts[tab] ?? 0) + 1;
      }
      const firstTab = firstErrorTab(PROFILE_TAB_ORDER.map((id) => ({ id, errorCount: counts[id] })));
      if (firstTab) setActiveTab(firstTab);
      toast.error("Lütfen formdaki hataları düzeltin.");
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

  function reportPropagation(r: ApplyResult | undefined) {
    if (!r) return "";
    const skipped = r.lockedSkipped > 0 ? `, ${r.lockedSkipped} ilan kilitli olduğu için atlandı` : "";
    return ` ${r.updated} ilan güncellendi${skipped}.`;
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
      toast.success("Profil kaydedildi.");
      router.push(`/profiles/${created.id}`);
      return true;
    }
    const res = await updateProfileAction(profile.id, input, { propagate });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(`Profil kaydedildi.${reportPropagation(res.propagated)}`);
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
      toast.success(`${r.updated} ilan profilden güncellendi.${r.lockedSkipped > 0 ? ` ${r.lockedSkipped} ilan kilitli olduğu için atlandı.` : ""}`);
      setDialog(null);
      setDiffPreview(null);
      router.refresh();
    } finally {
      setApplying(false);
    }
  }

  const ready = isReady(readiness);
  const errorCounts = useMemo(() => errorCountsByTab(errors), [errors]);
  const readyMissing = readiness.filter((i) => !i.ok && !i.optional).length;
  const linkColors = colorValuesOf(values.form).map((c) => c.value);
  const linkBadge = (() => {
    if (!profile || !library) return { badge: null as string | number | null, tone: "default" as const };
    const byId = new Map(library.mockups.map((m) => [m.id, m]));
    const missing = linkColors.length > 0 ? missingColors(linkColors, links, byId).length : 0;
    if (missing > 0) return { badge: `${missing} renk eksik`, tone: "warn" as const };
    return { badge: links.length, tone: "default" as const };
  })();
  const tabs: SectionTabDef[] = [
    { id: "hazirlik", label: "Etsy'ye hazırlık", badge: ready ? "Hazır" : `${readyMissing} eksik`, badgeTone: ready ? "success" : "error", content: <ReadinessCard items={readiness} /> },
    { id: "genel", label: "Genel", badge: errorCounts["genel"], badgeTone: "error", content: (
      <>
      <Section
        title="Genel"
        description="Profil, yeniden kullanılabilir bir taslak ilan şablonudur. Profil adı yalnızca sizin içindir; oluşturulan ilanlarda (başlık, açıklama, etiket) geçmez."
      >
        <div className="space-y-1.5 md:max-w-md">
          <Label htmlFor="name">Profil adı</Label>
          <Input
            id="name"
            value={values.name}
            maxLength={80}
            placeholder="Örn. Comfort Colors Tişört"
            aria-invalid={errors.name ? true : undefined}
            onChange={(e) => set("name", e.target.value)}
          />
          <FieldError message={errors.name} />
        </div>

        {/* Not, stok ve aktiflik üstte */}
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="notes">Notlar</Label>
            <Textarea
              id="notes"
              className="min-h-9"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="Yalnızca sizin için; Etsy'ye gönderilmez."
            />
            <FieldError message={errors.notes} />
          </div>
          {/* Fiyat yalnizca "Fiyat" bolumunde (PriceVarySection) duzenlenir. */}
          <div className="space-y-1.5">
            <Label htmlFor="quantity">Stok adedi ({QUANTITY_MIN}–{QUANTITY_MAX})</Label>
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
            <Label>Durum</Label>
            <label className="flex h-9 items-center gap-2 text-sm">
              <Switch checked={values.isActive} onCheckedChange={(c) => set("isActive", c)} />
              Aktif
            </label>
          </div>
        </div>

        <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Taslak ilanın başlığı SKU kodudur (örn. <code>CHR-0001</code>); yapay zekâ başlıkları gelene kadar Toplu
            Düzenle&apos;den değiştirilir.
          </span>
        </p>

        {/* Geniş ekranda açıklama ve önizleme yan yana, dar ekranda alt alta */}
        {/* İkisi aynı yükseklikte; herhangi birinin sağ alt tutamağından boyutlandırılır, diğeri de değişir. */}
        <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex h-5 items-center justify-between">
            <Label htmlFor="description">Açıklama</Label>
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
            placeholder="Ürün açıklaması (İngilizce)"
          />
          <p className="text-xs text-muted-foreground">
            Şablon kodları Etsy&apos;ye gönderilirken ilanın o anki verisiyle değişir (ilanda kod olarak kalır). Eklemek için tıklayın:
          </p>
          <TemplateCodeChips targetId="description" value={values.description} onChange={(v) => set("description", v)} />
          <FieldError message={errors.description} />
        </div>
        <div className="space-y-1.5">
          <div className="flex h-5 items-center">
            <Label>Önizleme</Label>
          </div>
          <TemplatePreview
            label="Örnek değerlerle: başlık “Sample Title”, SKU ABC-0001, bölüm Halloween, 3 tasarım"
            text={values.description.trim() ? descriptionPreview.text : "Açıklama yazınca Etsy'de nasıl görüneceği burada önizlenir."}
            errors={values.description.trim() ? descriptionPreview.errors : []}
            warnings={values.description.trim() ? descriptionPreview.warnings : []}
            testId="description-preview"
            height={descHeight}
            boxRef={descSyncRef}
          />
        </div>
        </div>
      </Section>
      </>
    ) },
    { id: "varyasyonlar", label: "Varyasyonlar", badge: errorCounts["varyasyonlar"], badgeTone: "error", anchors: ["fiyat", "bedenler"], content: (
      <>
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
      />
      </>
    ) },
    { id: "kisisellestirme", label: "Kişiselleştirme", badge: errorCounts["kisisellestirme"], badgeTone: "error", content: (
      <>
      <Section
        id="kisisellestirme"
        title="Kişiselleştirme"
        description="Alıcının sipariş verirken doldurduğu alanlar. Etsy'ye soru listesi olarak gönderilir."
      >
        <PersonalizationEditor
          value={values.personalization}
          onChange={(next) => set("personalization", next)}
          newKey={nextKey}
          error={errors.personalization}
        />
      </Section>
      </>
    ) },
    { id: "etsy", label: "Etsy Ayarları", badge: errorCounts["etsy"], badgeTone: "error", content: (
      <>
      <Section id="etsy" title="Etsy Ayarları" description="Boş bırakılırsa Ayarlar'daki varsayılan kullanılır.">
        {!connected && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            Etsy&apos;ye bağlı değil veya seçenekler alınamadı ({options.error}). Kimlikleri elle girebilirsiniz; değerler
            yine kaydedilir.
          </p>
        )}

        <div className="space-y-2">
          <Label>Kategori (taxonomy)</Label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{taxonomyPath ?? "Seçilmedi (Ayarlar'daki varsayılan)"}</span>
            {values.taxonomyId != null && (
              <Button type="button" variant="link" size="xs" onClick={() => set("taxonomyId", null)}>
                Temizle
              </Button>
            )}
          </div>
          {connected && options.taxonomy.length > 0 ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setTaxOpen(true)}>
                <Search /> Kategori seç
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
              aria-label="Kategori ID"
              className="md:max-w-xs"
              inputMode="numeric"
              placeholder="Kategori ID (sayı)"
              value={values.taxonomyId == null ? "" : String(values.taxonomyId)}
              onChange={(e) => {
                const n = Number(e.target.value.trim());
                set("taxonomyId", e.target.value.trim() !== "" && Number.isInteger(n) && n > 0 ? n : null);
              }}
            />
          )}
          <FieldError message={errors.taxonomyId} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="shipping">Kargo profili</Label>
            {connected ? (
              <OptionSelect id="shipping" value={values.shippingProfileId} onChange={(v) => set("shippingProfileId", v)} items={options.shippingProfiles} placeholder="Kargo profili seçin" />
            ) : (
              <Input id="shipping" inputMode="numeric" placeholder="Kargo profili ID" value={values.shippingProfileId} onChange={(e) => set("shippingProfileId", e.target.value.trim())} />
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return">İade politikası</Label>
            {connected ? (
              <OptionSelect id="return" value={values.returnPolicyId} onChange={(v) => set("returnPolicyId", v)} items={options.returnPolicies} placeholder="İade politikası seçin" />
            ) : (
              <Input id="return" inputMode="numeric" placeholder="İade politikası ID" value={values.returnPolicyId} onChange={(e) => set("returnPolicyId", e.target.value.trim())} />
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="readiness">Hazırlık süresi (processing profile)</Label>
            {connected ? (
              <OptionSelect id="readiness" value={values.readinessStateId} onChange={(v) => set("readinessStateId", v)} items={options.readinessStates} placeholder="Hazırlık süresi seçin" />
            ) : (
              <Input id="readiness" inputMode="numeric" placeholder="Readiness state ID" value={values.readinessStateId} onChange={(e) => set("readinessStateId", e.target.value.trim())} />
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whomade">Kim yaptı?</Label>
            <SimpleSelect id="whomade" value={values.whoMade} onChange={(v) => set("whoMade", v as WhoMade)} items={WHO_MADE.map((v) => ({ value: v, label: WHO_MADE_LABELS[v] }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whenmade">Ne zaman yapıldı?</Label>
            <SimpleSelect id="whenmade" value={values.whenMade} onChange={(v) => set("whenMade", v as WhenMade)} items={WHEN_MADE_ITEMS} />
            <FieldError message={errors.whenMade} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="type">Ürün tipi</Label>
            <SimpleSelect
              id="type"
              value={values.isDigital ? "download" : "physical"}
              onChange={(v) => set("isDigital", v === "download")}
              items={[
                { value: "physical", label: "Fiziksel ürün" },
                { value: "download", label: "Dijital indirme" },
              ]}
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <Switch checked={values.isSupply} onCheckedChange={(c) => set("isSupply", c)} />
          Malzeme/ekipman (supply) olarak etiketle
        </label>

        <div className="space-y-2">
          <Label>Üretim ortakları (Etsy&apos;ye kayıtlı)</Label>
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
            <Input
              aria-label="Üretim ortağı ID'leri"
              placeholder="Üretim ortağı ID'leri (virgülle ayırın)"
              value={values.productionPartnerIds.join(", ")}
              onChange={(e) => set("productionPartnerIds", splitList(e.target.value))}
            />
          )}
        </div>
      </Section>
      </>
    ) },
    { id: "ozellikler", label: "Kategori özellikleri", badge: errorCounts["ozellikler"], badgeTone: "error", content: (
      <>
      <Section
        id="ozellikler"
        title="Kategori özellikleri"
        description="Seçili kategorinin Etsy özellikleri (örn. Occasion, Holiday). Beden ve Renk burada değil, varyasyon olarak yönetilir."
      >
        <AttributesEditor
          taxonomyLabel={effectiveTaxonomyLabel}
          state={attrState}
          value={values.attributes}
          onChange={(next) => set("attributes", next)}
          onReload={() => void loadAttributes(effectiveTaxonomyId)}
          canLoad={connected && effectiveTaxonomyId != null}
        />
        <FieldError message={errors.attributes} />
      </Section>
      </>
    ) },
    { id: "ek-alanlar", label: "Etiketler ve ek alanlar", badge: errorCounts["ek-alanlar"], badgeTone: "error", content: (
      <>
      <Section id="ek-alanlar" title="Etiketler ve ek alanlar" description="Taslak ilanlara kopyalanan varsayılanlar.">
        <div className="space-y-1.5">
          <Label htmlFor="tags">Etiketler (profil etiket kütüphanesi)</Label>
          <TagInput
            id="tags"
            value={values.tags}
            onChange={(next) => set("tags", next)}
            max={MAX_TAGS}
            noun="etiket"
            validate={validateTag}
            placeholder="Örn. funny shirt"
            error={errors.tags}
          />
          <p className="text-xs text-muted-foreground">
            Yeni taslak ilanlara, bölüm etiketlerinden sonra eklenir (tekrarsız, en fazla {MAX_TAGS}). Mevcut ilanlar otomatik değişmez.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="styles">Stiller</Label>
          <TagInput
            id="styles"
            value={values.styles}
            onChange={(next) => set("styles", next)}
            max={MAX_STYLES}
            maxLength={MAX_STYLE_LENGTH}
            validate={validateStyle}
            noun="stil"
            placeholder="Örn. Casual"
            error={errors.styles}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="materials">Malzemeler</Label>
          <TagInput
            id="materials"
            value={values.materials}
            onChange={(next) => set("materials", next)}
            max={MAX_MATERIALS}
            maxLength={MATERIAL_MAX}
            validate={validateMaterial}
            noun="malzeme"
            placeholder="Örn. cotton, ink (yalnızca harf, rakam, boşluk)"
            error={errors.materials}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="itemWeight">Ürün ağırlığı</Label>
            <div className="flex gap-2">
              <Input id="itemWeight" inputMode="decimal" value={values.itemWeight} onChange={(e) => set("itemWeight", e.target.value)} aria-invalid={errors.itemWeight ? true : undefined} />
              <SimpleSelect
                className="w-28"
                value={values.itemWeightUnit === "" ? NONE : values.itemWeightUnit}
                onChange={(v) => set("itemWeightUnit", v === NONE ? "" : (v as WeightUnit))}
                items={WEIGHT_ITEMS}
              />
            </div>
            <FieldError message={errors.itemWeight ?? errors.itemWeightUnit} />
          </div>
          <div className="space-y-1.5">
            <Label>Boyutlar (uzunluk × genişlik × yükseklik)</Label>
            <div className="flex gap-2">
              <Input aria-label="Uzunluk" inputMode="decimal" placeholder="U" value={values.itemLength} onChange={(e) => set("itemLength", e.target.value)} />
              <Input aria-label="Genişlik" inputMode="decimal" placeholder="G" value={values.itemWidth} onChange={(e) => set("itemWidth", e.target.value)} />
              <Input aria-label="Yükseklik" inputMode="decimal" placeholder="Y" value={values.itemHeight} onChange={(e) => set("itemHeight", e.target.value)} />
              <SimpleSelect
                className="w-28"
                value={values.itemDimensionsUnit === "" ? NONE : values.itemDimensionsUnit}
                onChange={(v) => set("itemDimensionsUnit", v === NONE ? "" : (v as DimensionUnit))}
                items={DIM_ITEMS}
              />
            </div>
            <FieldError message={errors.itemLength ?? errors.itemDimensionsUnit} />
          </div>
        </div>

        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={values.shouldAutoRenew} onCheckedChange={(c) => set("shouldAutoRenew", c)} />
            Otomatik yenile (süre dolunca 4 ay uzatır)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={values.isTaxable} onCheckedChange={(c) => set("isTaxable", c)} />
            Vergiye tabi (mağaza vergi oranları uygulanır)
          </label>
        </div>
      </Section>
      </>
    ) },
    { id: "gorseller", label: "Görseller", badge: errorCounts["gorseller"], badgeTone: "error", content: (
      <>
      <MediaSection
        profileId={profile?.id ?? null}
        state={media}
        onChange={setMedia}
        driveConnected={driveConnected}
      />
      </>
    ) },
    { id: "bos-mockup", label: "Boş mockup eşleştirme", badge: linkBadge.badge, badgeTone: linkBadge.tone, content: (
      <MockupLinksSection profileId={profile?.id ?? null} library={library} links={links} onLinks={setLinks} colors={colorValuesOf(values.form)} />
    ) },
    ...extraTabs,
  ];

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {diffPreview && diffPreview.summary.affected > 0 && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm"
          data-testid="propagation-banner"
        >
          <RefreshCw className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1">
            Bağlı ilanlardan {diffPreview.summary.affected} tanesi profilin güncel halinden farklı.
          </p>
          <Button type="button" size="sm" onClick={() => setDialog("apply")}>
            Önizle ve uygula
          </Button>
        </div>
      )}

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

      <SectionTabs tabs={tabs} active={activeTab} onActiveChange={setActiveTab} defaultTab="genel" ariaLabel="Profil bölümleri" />


      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        {stats.limitError && (
          <p className="mr-auto text-sm text-destructive" role="alert">
            {stats.limitError}; kaydedilemez.
          </p>
        )}
        <Link href="/profiles" className={buttonVariants({ variant: "outline" })}>
          Vazgeç
        </Link>
        <Button type="submit" disabled={pending || overLimit}>
          <Save /> {pending ? "Kaydediliyor..." : "Kaydet"}
        </Button>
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
    </form>
  );
}
