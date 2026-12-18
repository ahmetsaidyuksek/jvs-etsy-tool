// "Yayina hazirlik" kontrolu: SAF fonksiyon (I/O yok, "server-only" yok; client ve server kullanir).
// Hatalar (error) Etsy'ye gonderimi engeller; uyarilar (warn) engellemez. Dogrulama kurallari tek kaynaktan gelir:
// etsy/limits.ts dogrulayicilari ve sync/payload.ts resolveListing (gonderimle ayni kurallar).
import { charCount, validateDescription, validatePriceCents, validateTags, validateTitle } from "@/lib/etsy/limits";
import type { ListingDTO } from "@/lib/listing-types";
import { questionIssues } from "@/lib/personalization";
import type { ListingDefaults } from "@/lib/settings";
import { RESOLVE_MESSAGES, resolveListing } from "@/lib/sync/payload";
import type { TemplateExtra } from "@/lib/templates/listing-template";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";

export const READINESS_TAGS_TARGET = 13;
export const READINESS_IMAGES_MIN = 5;
export const READINESS_TITLE_MIN = 40;
export const READINESS_DESCRIPTION_MIN = 200;

export type ReadinessLevel = "error" | "warn";
export type ReadinessItem = {
  id: string;
  level: ReadinessLevel;
  message: string;
  fix?: { href: string; label: string };
};

export type ReadinessContext = {
  defaults: ListingDefaults;
  /** Sablon kodlari ({sku}, {section}, {designs}) icin; verilmezse listing.sku kullanilir */
  template?: TemplateExtra;
  /** Mockup'tan uretilmis ilan gorsellerinin renkleri; bilinmiyorsa (undefined) mockup uyarisi yapilmaz */
  mockupColors?: readonly string[];
  /** Profilin renk varyasyonu adi (varsayilan "Color") */
  colorName?: string;
  /** Mesajlarin dili (verilmezse Turkce) */
  t?: TFunction;
};

export type ReadinessResult = {
  /** false = kontrol uygulanmaz (magazadan iceri aktarilan ilan Etsy'ye hic gonderilmez) */
  applicable: boolean;
  items: ReadinessItem[];
  errors: number;
  warnings: number;
  /** Hata yok (uyari olabilir) */
  ready: boolean;
};

export function checkListingReadiness(l: ListingDTO, ctx: ReadinessContext): ReadinessResult {
  if (l.origin === "imported") return { applicable: false, items: [], errors: 0, warnings: 0, ready: true };
  const T = ctx.t ?? DEFAULT_T;
  const settings = { href: "/settings", label: T("rd.fixOpenSettings") };

  const edit = (label: string) => ({ href: `/listings/${l.id}`, label });
  const items: ReadinessItem[] = [];
  const err = (id: string, message: string, fix?: ReadinessItem["fix"]) => items.push({ id, level: "error", message, fix });
  const warn = (id: string, message: string, fix?: ReadinessItem["fix"]) => items.push({ id, level: "warn", message, fix });

  // Gonderimle ayni cozumleme: sablon kodlari cozulmus baslik/aciklama + engelleyici hatalar
  const resolved = resolveListing(l, { defaults: ctx.defaults, template: ctx.template, t: ctx.t });
  const titleLen = charCount(resolved.title.trim());
  const descLen = charCount(resolved.description.trim());

  // --- Hatalar ---
  if (l.images.length === 0) err("images_none", T("rd.imagesNone"), edit(T("rd.fixAddImage")));

  // titleProblem: Turkce kaynak metin (tekrar eleme icin); gosterilen metin T ile yeniden uretilir.
  const titleProblem = !l.title.trim() ? "Title is required" : (resolved.errors.find((e) => e.startsWith("Title")) ?? validateTitle(resolved.title));
  if (titleProblem) {
    const shown = !l.title.trim() ? T("lim.titleRequired") : titleProblem.includes("{title}") ? T("lim.titleCode") : (validateTitle(resolved.title, T) ?? titleProblem);
    err("title", shown, edit(T("rd.fixEditTitle")));
  }

  if (!l.description.trim()) err("description", T("rd.descEmpty"), edit(T("rd.fixWriteDesc")));
  else {
    const d = resolved.errors.find((e) => e.startsWith("Description"));
    if (d) err("description", validateDescription(resolved.description, T) ?? d, edit(T("rd.fixEditDesc")));
  }

  const priceProblem = validatePriceCents(l.price);
  if (priceProblem) err("price", validatePriceCents(l.price, undefined, T) ?? priceProblem, edit(T("rd.fixEditPrice")));

  const noCombo =
    resolved.errors.includes(RESOLVE_MESSAGES.noEnabledProduct) ||
    (l.variations.length > 0 && !l.variations.some((v) => v.isEnabled));
  if (noCombo) err("no_combo", T("rd.noCombo"), edit(T("rd.fixEditVariations")));

  if (!(l.taxonomyId ?? ctx.defaults.taxonomyId)) err("taxonomy", T("rd.taxonomy"), settings);
  if (!l.isDigital) {
    if (!(l.shippingProfileId ?? ctx.defaults.shippingProfileId)) err("shipping", T("rd.shipping"), settings);
    if (!(l.returnPolicyId ?? ctx.defaults.returnPolicyId)) err("returns", T("rd.returns"), settings);
    if (!(l.readinessStateId ?? ctx.defaults.readinessStateId)) err("readiness_state", T("rd.readinessState"), settings);
  }

  const personalizationMessages = new Set<string>();
  for (const q of l.personalization) {
    for (const issue of questionIssues(q)) {
      personalizationMessages.add(issue);
      err("personalization", issue, edit(T("rd.fixEditPersonalization")));
    }
  }

  const tagsProblem = validateTags(l.tags);
  if (tagsProblem) err("tags", validateTags(l.tags, T) ?? tagsProblem, edit(T("rd.fixEditTags")));

  // Gonderimin diger dogrulama hatalari (fiyat/adet/varyasyon/gorsel/malzeme/SKU...): yinelenenler elenir
  const specific = new Set<string>([
    RESOLVE_MESSAGES.descriptionEmpty,
    RESOLVE_MESSAGES.taxonomy,
    RESOLVE_MESSAGES.shipping,
    RESOLVE_MESSAGES.returns,
    RESOLVE_MESSAGES.readinessState,
    RESOLVE_MESSAGES.noEnabledProduct,
    ...(titleProblem ? [titleProblem] : []),
    ...(tagsProblem ? [tagsProblem] : []),
    ...(priceProblem ? [priceProblem] : []),
  ]);
  let other = 0;
  for (const e of resolved.errors) {
    if (specific.has(e) || personalizationMessages.has(e)) continue;
    if (e.startsWith("Title") || e.startsWith("Description")) continue; // yukarida basliga/aciklamaya ozel raporlandi
    other += 1;
    err(`etsy_${other}`, e, edit(T("rd.fixEditListing")));
  }

  // --- Uyarilar (engellemez) ---
  if (l.tags.length < READINESS_TAGS_TARGET && !tagsProblem) {
    warn("tags_few", T("rd.tagsFew", { count: l.tags.length, target: READINESS_TAGS_TARGET }), edit(T("rd.fixAddTag")));
  }
  if (l.images.length > 0 && l.images.length < READINESS_IMAGES_MIN) {
    warn("images_few", T("rd.imagesFew", { count: l.images.length, min: READINESS_IMAGES_MIN }), edit(T("rd.fixAddImage")));
  }
  if (!titleProblem && titleLen < READINESS_TITLE_MIN) {
    warn("title_short", T("rd.titleShort", { len: titleLen, min: READINESS_TITLE_MIN }), edit(T("rd.fixEditTitle")));
  }
  if (l.description.trim() && descLen < READINESS_DESCRIPTION_MIN) {
    warn("description_short", T("rd.descShort", { len: descLen, min: READINESS_DESCRIPTION_MIN }), edit(T("rd.fixEditDesc")));
  }
  if (l.materials.length === 0) warn("materials", T("rd.materialsNone"), edit(T("rd.fixAddMaterial")));
  if (!l.profileId) warn("no_profile", T("rd.noProfile"));
  for (const w of resolved.warnings) warn("template", w, edit(T("rd.fixEditTemplate")));

  if (ctx.mockupColors !== undefined) {
    const colorName = ctx.colorName ?? "Color";
    const enabledColors = [...new Set(l.variations.filter((v) => v.propertyName === colorName && v.isEnabled).map((v) => v.value))];
    const have = new Set(ctx.mockupColors.map((c) => c.toLowerCase()));
    const missing = enabledColors.filter((c) => !have.has(c.toLowerCase()));
    if (missing.length > 0) {
      const shown = missing.slice(0, 5).join(", ") + (missing.length > 5 ? ` +${missing.length - 5}` : "");
      warn("mockups_missing", T("rd.mockupsMissing", { colors: shown }), { href: "/mockup", label: T("rd.fixMockup") });
    }
  }

  items.sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1));
  const errors = items.filter((i) => i.level === "error").length;
  return { applicable: true, items, errors, warnings: items.length - errors, ready: errors === 0 };
}

/** Liste rozeti / filtre icin kisa durum. */
export function readinessLabel(r: Pick<ReadinessResult, "applicable" | "errors" | "warnings">): "none" | "ready" | "errors" | "warnings" {
  if (!r.applicable) return "none";
  if (r.errors > 0) return "errors";
  return r.warnings > 0 ? "warnings" : "ready";
}
