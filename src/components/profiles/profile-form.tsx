"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Info, Plus, RefreshCw, Save, Search, Trash2 } from "lucide-react";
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
  type PriceVaryOn,
  type WeightUnit,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";
import { DEFAULT_TEXT_CHAR_LIMIT } from "@/lib/personalization";
import {
  MATERIAL_MAX,
  QUANTITY_MAX,
  QUANTITY_MIN,
  VARIATION_VALUE_MAX,
  validateMaterial,
  validateStyle,
  validateTag,
  validateVariationValue,
} from "@/lib/etsy/limits";
import type { EtsyFeeConfig } from "@/lib/profiles/fees";
import { isOverProductLimit } from "@/lib/profiles/matrix";
import { computeReadiness, type ReadinessDefaults } from "@/lib/profiles/readiness";
import { MAX_COLORS, MAX_SIZES, profileInputSchema, type ProfileDTO, type ProfileInput, type Shade } from "@/lib/profiles/types";
import { cn } from "@/lib/utils";
import { AttributesEditor, type AttributeLoadState } from "./attributes-editor";
import {
  CollapsiblePanel,
  FieldError,
  MoveButtons,
  usePanelState,
  NONE,
  OptionSelect,
  Section,
  SimpleSelect,
  centsOf,
  dollars,
  moveItem,
  nextKey,
  num,
  splitList,
} from "./form-parts";
import { ProductCounter } from "./product-counter";
import { PriceVarySection } from "./price-vary-section";
import {
  buildCellsInput,
  buildColorsInput,
  buildSizeGroupsInput,
  cellId,
  cellsFromDTO,
  effectivePricesCents,
  groupsFromDTO,
  templatePreviewData,
  initialPriceMode,
  type CellMap,
  type GroupPriceMap,
} from "./pricing-state";
import { PersonalizationEditor, type PersonalizationState } from "./personalization-editor";
import { MediaSection } from "./media-section";
import { ReadinessCard } from "./readiness-card";
import { TemplateCodeChips, TemplatePreview } from "@/components/templates/template-help";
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

type SizeRow = { key: string; value: string; price: string; cost: string };
type ColorRow = { key: string; value: string; shade: Shade; price: string; cost: string };

type Values = {
  name: string;
  isActive: boolean;
  description: string;
  price: string;
  quantity: string;
  notes: string;
  sizeName: string;
  sizes: SizeRow[];
  colorName: string;
  colors: ColorRow[];
  cells: CellMap;
  priceVaryOn: PriceVaryOn;
  groups: GroupPriceMap;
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
  const sizes: SizeRow[] = (p?.sizes ?? []).map((s) => ({
    key: nextKey(),
    value: s.value,
    price: dollars(s.priceCents),
    cost: dollars(s.costCents),
  }));
  const colors: ColorRow[] = (p?.colors ?? []).map((c) => ({
    key: nextKey(),
    value: c.value,
    shade: c.shade,
    price: dollars(c.priceCents ?? null),
    cost: dollars(c.costCents ?? null),
  }));
  const cells: CellMap = cellsFromDTO(p?.cellOverrides, sizes, colors);
  const pers = p?.personalization;
  return {
    name: p?.name ?? "",
    isActive: p?.isActive ?? true,
    description: p?.description ?? "",
    price: p ? dollars(p.price) : "",
    quantity: String(p?.quantity ?? 999),
    notes: p?.notes ?? "",
    sizeName: p?.sizeName ?? "Size",
    sizes,
    colorName: p?.colorName ?? "Color",
    colors,
    cells,
    priceVaryOn: initialPriceMode(p),
    groups: groupsFromDTO(p?.sizeGroupPrices),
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
    sizeName: v.sizeName,
    sizes: v.sizes.map((s) => ({ value: s.value, price: num(s.price), cost: num(s.cost) })),
    colorName: v.colorName,
    colors: buildColorsInput(v.colors),
    cells: buildCellsInput(v.sizes, v.colors, v.cells),
    priceVaryOn: v.priceVaryOn,
    sizeGroups: buildSizeGroupsInput(v.sizes, v.groups),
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

const WHEN_MADE_ITEMS: Option[] = WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabel(v) }));
const WEIGHT_ITEMS: Option[] = [{ value: NONE, label: "Seçilmedi" }, ...WEIGHT_UNITS.map((u) => ({ value: u, label: u }))];
const DIM_ITEMS: Option[] = [{ value: NONE, label: "Seçilmedi" }, ...DIMENSION_UNITS.map((u) => ({ value: u, label: u }))];

// --- Form ------------------------------------------------------------------------

export function ProfileForm({
  profile,
  options,
  feeConfig,
  defaults,
  media: initialMedia = null,
  driveConnected = false,
  linkedCount = 0,
}: {
  /** Profile bagli ilan sayisi (kayitli profil icin) */
  linkedCount?: number;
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
  const [quickError, setQuickError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [taxOpen, setTaxOpen] = useState(false);
  const [sizeQuick, setSizeQuick] = useState("");
  const [lightQuick, setLightQuick] = useState("");
  const [darkQuick, setDarkQuick] = useState("");
  const [attrState, setAttrState] = useState<AttributeLoadState>({ status: "idle" });
  const [media, setMedia] = useState<ProfileMediaState>(initialMedia ?? EMPTY_MEDIA_STATE);
  // Senkron/yenileme sonrasi sunucudan yeni medya gelirse state'i tazele (medya degisiklikleri aninda kaydedilir)
  const [seenMedia, setSeenMedia] = useState(initialMedia);
  if (initialMedia !== seenMedia) {
    setSeenMedia(initialMedia);
    if (initialMedia) setMedia(initialMedia);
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

  const patchSizePrice = useCallback(
    (key: string, patch: { price?: string; cost?: string }) =>
      setValues((prev) => ({ ...prev, sizes: prev.sizes.map((s) => (s.key === key ? { ...s, ...patch } : s)) })),
    [],
  );
  const patchColorPrice = useCallback(
    (key: string, patch: { price?: string; cost?: string }) =>
      setValues((prev) => ({ ...prev, colors: prev.colors.map((c) => (c.key === key ? { ...c, ...patch } : c)) })),
    [],
  );
  const patchGroups = useCallback(
    (fn: (prev: GroupPriceMap) => GroupPriceMap) => setValues((prev) => ({ ...prev, groups: fn(prev.groups) })),
    [],
  );
  const patchCells = useCallback(
    (fn: (prev: CellMap) => CellMap) => setValues((prev) => ({ ...prev, cells: fn(prev.cells) })),
    [],
  );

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
  const lightCount = values.colors.filter((c) => c.shade === "light").length;
  const darkCount = values.colors.length - lightCount;
  const namedSizes = values.sizes.filter((s) => s.value.trim()).length;
  const namedColors = values.colors.filter((c) => c.value.trim()).length;
  const overLimit = isOverProductLimit(namedSizes, namedColors);

  // Varyasyonlar kartı: açılır paneller + özetler
  const panels = usePanelState("profile-variation-panels", ["sizes", "colors", "pricing"] as const, ["sizes", "colors", "pricing"]);
  const sizeGroupCount = new Set(
    values.sizes.filter((s) => s.value.includes(" / ")).map((s) => s.value.split(" / ")[0].trim()),
  ).size;
  const comboTotal = namedSizes * namedColors;
  const comboOff = values.sizes.reduce(
    (n, s) =>
      n + (s.value.trim() ? values.colors.filter((c) => c.value.trim() && values.cells[cellId(s.key, c.key)]?.off).length : 0),
    0,
  );
  const errorIn = (prefixes: string[]) => Object.keys(errors).some((k) => prefixes.some((p) => k === p || k.startsWith(`${p}.`)));
  const sizesHaveError = errorIn(["sizes", "sizeName"]) || (quickError !== null && values.sizes.length === 0);
  const colorsHaveError = errorIn(["colors", "colorName"]);
  const pricingHasError = errorIn(["price", "baseCost", "buyerShipping", "cells"]);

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

  // --- Bedenler
  function addSizes() {
    const existing = new Set(values.sizes.map((s) => s.value.trim().toLowerCase()));
    const added: SizeRow[] = [];
    let problem: string | null = null;
    for (const v of splitList(sizeQuick)) {
      if (existing.has(v.toLowerCase())) continue;
      const bad = validateVariationValue(v, "Beden adı");
      if (bad) {
        problem ??= bad;
        continue;
      }
      existing.add(v.toLowerCase());
      added.push({ key: nextKey(), value: v, price: "", cost: "" });
    }
    setQuickError(problem);
    if (added.length === 0) return;
    set("sizes", [...values.sizes, ...added]);
    setSizeQuick(problem ? sizeQuick : "");
  }
  function updateSize(key: string, patch: Partial<SizeRow>) {
    set("sizes", values.sizes.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }
  function removeSize(key: string) {
    setValues((prev) => ({
      ...prev,
      sizes: prev.sizes.filter((s) => s.key !== key),
      cells: Object.fromEntries(Object.entries(prev.cells).filter(([id]) => !id.startsWith(`${key}|`))),
    }));
  }

  // --- Renkler
  function addColors(text: string, shade: Shade) {
    const existing = new Set(values.colors.map((c) => c.value.trim().toLowerCase()));
    const added: ColorRow[] = [];
    let problem: string | null = null;
    for (const v of splitList(text)) {
      if (existing.has(v.toLowerCase())) continue;
      const bad = validateVariationValue(v, "Renk adı");
      if (bad) {
        problem ??= bad;
        continue;
      }
      existing.add(v.toLowerCase());
      added.push({ key: nextKey(), value: v, shade, price: "", cost: "" });
    }
    setQuickError(problem);
    if (added.length === 0) return;
    set("colors", [...values.colors, ...added]);
    if (shade === "light") setLightQuick("");
    else setDarkQuick("");
  }
  function updateColor(key: string, patch: Partial<ColorRow>) {
    set("colors", values.colors.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }
  function removeColor(key: string) {
    setValues((prev) => ({
      ...prev,
      colors: prev.colors.filter((c) => c.key !== key),
      cells: Object.fromEntries(Object.entries(prev.cells).filter(([id]) => !id.endsWith(`|${key}`))),
    }));
  }

  function togglePartner(id: string, checked: boolean) {
    set(
      "productionPartnerIds",
      checked ? [...new Set([...values.productionPartnerIds, id])] : values.productionPartnerIds.filter((p) => p !== id),
    );
  }

  // --- Aciklama sablonu onizlemesi: ornek degerlerle (baslik/SKU/bolum/tasarim sayisi) ve profilin etkin kombinasyonlariyla
  const descriptionPreview = useMemo(() => {
    const data = templatePreviewData(
      { mode: values.priceVaryOn, basePrice: values.price, baseCost: values.baseCost, sizes: values.sizes, colors: values.colors, groups: values.groups, cells: values.cells },
      values.sizeName,
      values.colorName,
      "Sample Title",
    );
    const ctx = buildTemplateContext(data, { skuCode: "ABC-0001", sectionName: "Halloween", designCount: 3 }, { sizePropertyName: values.sizeName, colorPropertyName: values.colorName });
    const r = resolveTemplate(values.description, ctx);
    const limit = values.description.trim() ? validateDescription(r.text) : null;
    return { text: r.text, errors: limit ? [limit] : [], warnings: r.unknown.map(unknownCodeWarning) };
  }, [values]);

  // --- Etsy'ye hazirlik (canli)
  const readiness = useMemo(() => {
    const baseP = centsOf(values.price);
    const sizes = values.sizes.filter((s) => s.value.trim());
    const colors = values.colors.filter((c) => c.value.trim());
    const prices = effectivePricesCents({
      mode: values.priceVaryOn,
      basePrice: values.price,
      baseCost: values.baseCost,
      sizes: values.sizes,
      colors: values.colors,
      groups: values.groups,
      cells: values.cells,
    });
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
        sizeCount: sizes.length,
        colorCount: colors.length,
        cellPricesCents: prices,
        personalization: toInput(values).personalization ?? {},
        tagCount: values.tags.length,
        missingRequiredAttributes: missing,
        media: profile
          ? {
              colors: colors.map((c) => c.value.trim()),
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

      <ReadinessCard items={readiness} />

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

        <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Taslak ilanın başlığı SKU kodudur (örn. <code>CHR-0001</code>); yapay zekâ başlıkları gelene kadar Toplu
            Düzenle&apos;den değiştirilir.
          </span>
        </p>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="description">Açıklama</Label>
            <span className={cn("text-xs tabular-nums", values.description.length > 13000 ? "text-destructive" : "text-muted-foreground")}>
              {values.description.length}/13000
            </span>
          </div>
          <Textarea
            id="description"
            className="min-h-48"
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
          {values.description.trim() && (
            <TemplatePreview
              label="Önizleme (örnek değerlerle: başlık “Sample Title”, SKU ABC-0001, bölüm Halloween, 3 tasarım)"
              text={descriptionPreview.text}
              errors={descriptionPreview.errors}
              warnings={descriptionPreview.warnings}
              testId="description-preview"
            />
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Fiyat yalnizca "Fiyat" bolumunde (PriceVarySection) duzenlenir. */}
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
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={values.isActive} onCheckedChange={(c) => set("isActive", c)} />
              Aktif
            </label>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notes">Notlar</Label>
          <Textarea
            id="notes"
            className="min-h-16"
            value={values.notes}
            onChange={(e) => set("notes", e.target.value)}
            placeholder="Yalnızca sizin için; Etsy'ye gönderilmez."
          />
          <FieldError message={errors.notes} />
        </div>
      </Section>

      <Section
        id="varyasyonlar"
        title="Varyasyonlar ve kombinasyonlar"
        description="Bedenler, renkler ve her beden × renk kombinasyonunun fiyatı / açık-kapalı durumu tek yerde. Her bölümü başlığına tıklayarak açıp kapatabilirsiniz."
        actions={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => panels.setAll(true)}>
              Hepsini aç
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => panels.setAll(false)}>
              Hepsini kapat
            </Button>
          </>
        }
      >
        <CollapsiblePanel
          id="bedenler"
          title="Bedenler"
          open={panels.open.sizes || sizesHaveError}
          onToggle={() => panels.toggle("sizes")}
          hasError={sizesHaveError}
          summary={`${namedSizes} beden${sizeGroupCount > 0 ? ` · ${sizeGroupCount} grup` : ""}`}
        >
        <p className="text-sm text-muted-foreground">
          İlanda beden varyasyonu olarak görünür (Etsy en fazla 2 varyasyon özelliğine izin verir: Beden ve Renk). Modelleri
          &apos;Short Sleeve / S&apos; biçiminde yazarsanız &apos;Short Sleeve&apos; model grubu olur.
        </p>
        <div className="space-y-1.5 md:max-w-xs">
          <div className="flex items-center justify-between">
            <Label htmlFor="sizeName">Varyasyon adı</Label>
            <span className="text-xs tabular-nums text-muted-foreground">{values.sizeName.length}/{VARIATION_VALUE_MAX}</span>
          </div>
          <Input
            id="sizeName"
            value={values.sizeName}
            maxLength={VARIATION_VALUE_MAX}
            aria-invalid={errors.sizeName ? true : undefined}
            onChange={(e) => set("sizeName", e.target.value)}
          />
          <FieldError message={errors.sizeName} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sizeQuick">Hızlı ekle</Label>
          <div className="flex gap-2">
            <Input
              id="sizeQuick"
              value={sizeQuick}
              placeholder="S, M, L, XL, 2XL"
              onChange={(e) => {
                setSizeQuick(e.target.value);
                setQuickError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSizes();
                }
              }}
            />
            <Button type="button" variant="outline" onClick={addSizes} disabled={!sizeQuick.trim()}>
              <Plus /> Ekle
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Her değer en fazla {VARIATION_VALUE_MAX} karakter; parantez ( ) kullanılamaz.</p>
        </div>

        {values.sizes.length > 0 && (
          <div className="space-y-2">
            {values.sizes.map((s, i) => (
              <div key={s.key} className="space-y-1">
              <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                <Input
                  aria-label="Beden değeri"
                  value={s.value}
                  maxLength={VARIATION_VALUE_MAX}
                  aria-invalid={errors[`sizes.${i}.value`] ? true : undefined}
                  onChange={(e) => updateSize(s.key, { value: e.target.value })}
                />
                <div className="flex justify-end">
                  <MoveButtons index={i} count={values.sizes.length} onMove={(a, b) => set("sizes", moveItem(values.sizes, a, b))} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Bedeni kaldır" onClick={() => removeSize(s.key)}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <FieldError message={errors[`sizes.${i}.value`] ?? errors[`sizes.${i}.price`] ?? errors[`sizes.${i}.cost`]} />
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground tabular-nums">
          {values.sizes.length}/{MAX_SIZES} beden
        </p>
        <FieldError message={quickError ?? errors.sizes} />
        </CollapsiblePanel>

        <CollapsiblePanel
          id="renkler"
          title="Renkler"
          open={panels.open.colors || colorsHaveError}
          onToggle={() => panels.toggle("colors")}
          hasError={colorsHaveError}
          summary={`${lightCount} açık · ${darkCount} koyu · ${namedColors} renk`}
        >
        <p className="text-sm text-muted-foreground">İlanda renk varyasyonu olarak görünür.</p>
        <div className="space-y-1.5 md:max-w-xs">
          <div className="flex items-center justify-between">
            <Label htmlFor="colorName">Varyasyon adı</Label>
            <span className="text-xs tabular-nums text-muted-foreground">{values.colorName.length}/{VARIATION_VALUE_MAX}</span>
          </div>
          <Input
            id="colorName"
            value={values.colorName}
            maxLength={VARIATION_VALUE_MAX}
            aria-invalid={errors.colorName ? true : undefined}
            onChange={(e) => set("colorName", e.target.value)}
          />
          <FieldError message={errors.colorName} />
        </div>

        <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Açık renkli mürekkeple basılan tasarımlar yalnızca <strong>koyu</strong> kıyafetlere, koyu mürekkepli
            tasarımlar yalnızca <strong>açık</strong> kıyafetlere basılır. Tasarım &quot;her ikisi&quot; ise tüm renkler
            kullanılır.
          </span>
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="lightQuick">Açık renkler</Label>
            <div className="flex gap-2">
              <Input
                id="lightQuick"
                value={lightQuick}
                placeholder="White, Ivory, Butter"
                onChange={(e) => {
                  setLightQuick(e.target.value);
                  setQuickError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addColors(lightQuick, "light");
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => addColors(lightQuick, "light")} disabled={!lightQuick.trim()}>
                <Plus /> Ekle
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="darkQuick">Koyu renkler</Label>
            <div className="flex gap-2">
              <Input
                id="darkQuick"
                value={darkQuick}
                placeholder="Black, Navy, Forest Green"
                onChange={(e) => {
                  setDarkQuick(e.target.value);
                  setQuickError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addColors(darkQuick, "dark");
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => addColors(darkQuick, "dark")} disabled={!darkQuick.trim()}>
                <Plus /> Ekle
              </Button>
            </div>
          </div>
        </div>

        {values.colors.length > 0 && (
          <div className="space-y-2">
            {values.colors.map((c, i) => (
              <div key={c.key} className="space-y-1">
              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                <Input
                  aria-label="Renk adı"
                  value={c.value}
                  maxLength={VARIATION_VALUE_MAX}
                  aria-invalid={errors[`colors.${i}.value`] ? true : undefined}
                  onChange={(e) => updateColor(c.key, { value: e.target.value })}
                />
                <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Ton">
                  {(["light", "dark"] as const).map((shade) => (
                    <button
                      key={shade}
                      type="button"
                      aria-pressed={c.shade === shade}
                      onClick={() => updateColor(c.key, { shade })}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        c.shade === shade ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {shade === "light" ? "Açık" : "Koyu"}
                    </button>
                  ))}
                </div>
                <div className="flex">
                  <MoveButtons index={i} count={values.colors.length} onMove={(a, b) => set("colors", moveItem(values.colors, a, b))} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Rengi kaldır" onClick={() => removeColor(c.key)}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <FieldError message={errors[`colors.${i}.value`]} />
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground tabular-nums">
          {lightCount} açık / {darkCount} koyu · toplam {values.colors.length}/{MAX_COLORS} renk
        </p>
        <FieldError message={quickError ?? errors.colors} />
        </CollapsiblePanel>

        <CollapsiblePanel
          id="fiyat"
          title="Fiyat, maliyet ve kombinasyonlar"
          open={panels.open.pricing || pricingHasError}
          onToggle={() => panels.toggle("pricing")}
          hasError={pricingHasError}
          summary={comboTotal > 0 ? `${comboTotal - comboOff}/${comboTotal} kombinasyon açık` : "kombinasyon yok"}
        >
        <p className="text-sm text-muted-foreground">
          Fiyatın neye göre değişeceğini seçin; maliyet aynı kipi izler. Tablodaki anahtarlarla her kombinasyonu açıp
          kapatabilirsiniz. Etsy ücretleri düşüldükten sonra net kâr ve marj gösterilir.
        </p>
        <PriceVarySection
          mode={values.priceVaryOn}
          onMode={(m) => set("priceVaryOn", m)}
          sizeName={values.sizeName}
          colorName={values.colorName}
          sizes={values.sizes}
          colors={values.colors}
          groups={values.groups}
          cells={values.cells}
          basePrice={values.price}
          baseCost={values.baseCost}
          buyerShipping={values.buyerShipping}
          onBasePrice={(v) => set("price", v)}
          onBaseCost={(v) => set("baseCost", v)}
          onBuyerShipping={(v) => set("buyerShipping", v)}
          feeConfig={feeConfig}
          errors={{ price: errors.price, baseCost: errors.baseCost, buyerShipping: errors.buyerShipping, cells: errors.cells }}
          onSizePatch={patchSizePrice}
          onColorPatch={patchColorPrice}
          onGroups={patchGroups}
          onCells={patchCells}
        />
        </CollapsiblePanel>

        <ProductCounter sizeCount={namedSizes} colorCount={namedColors} />
      </Section>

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

      <MediaSection
        profileId={profile?.id ?? null}
        state={media}
        onChange={setMedia}
        colors={values.colors.filter((c) => c.value.trim()).map((c) => ({ value: c.value.trim(), shade: c.shade }))}
        driveConnected={driveConnected}
      />

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        {overLimit && (
          <p className="mr-auto text-sm text-destructive" role="alert">
            Beden × renk sayısı 400&apos;ü aşıyor; kaydedilemez.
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
