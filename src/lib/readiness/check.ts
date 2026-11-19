// "Yayina hazirlik" kontrolu: SAF fonksiyon (I/O yok, "server-only" yok; client ve server kullanir).
// Hatalar (error) Etsy'ye gonderimi engeller; uyarilar (warn) engellemez. Dogrulama kurallari tek kaynaktan gelir:
// etsy/limits.ts dogrulayicilari ve sync/payload.ts resolveListing (gonderimle ayni kurallar).
import { charCount, validatePriceCents, validateTags, validateTitle } from "@/lib/etsy/limits";
import type { ListingDTO } from "@/lib/listing-types";
import { questionIssues } from "@/lib/personalization";
import type { ListingDefaults } from "@/lib/settings";
import { RESOLVE_MESSAGES, resolveListing } from "@/lib/sync/payload";
import type { TemplateExtra } from "@/lib/templates/listing-template";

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

const settings = { href: "/settings", label: "Ayarlar'ı aç" };

export function checkListingReadiness(l: ListingDTO, ctx: ReadinessContext): ReadinessResult {
  if (l.origin === "imported") return { applicable: false, items: [], errors: 0, warnings: 0, ready: true };

  const edit = (label: string) => ({ href: `/listings/${l.id}`, label });
  const items: ReadinessItem[] = [];
  const err = (id: string, message: string, fix?: ReadinessItem["fix"]) => items.push({ id, level: "error", message, fix });
  const warn = (id: string, message: string, fix?: ReadinessItem["fix"]) => items.push({ id, level: "warn", message, fix });

  // Gonderimle ayni cozumleme: sablon kodlari cozulmus baslik/aciklama + engelleyici hatalar
  const resolved = resolveListing(l, { defaults: ctx.defaults, template: ctx.template });
  const titleLen = charCount(resolved.title.trim());
  const descLen = charCount(resolved.description.trim());

  // --- Hatalar ---
  if (l.images.length === 0) err("images_none", "İlanda hiç görsel yok. Etsy'de yayınlamak için en az 1 görsel gerekir.", edit("Görsel ekle"));

  const titleProblem = !l.title.trim() ? "Başlık gerekli" : (resolved.errors.find((e) => e.startsWith("Başlık")) ?? validateTitle(resolved.title));
  if (titleProblem) err("title", titleProblem, edit("Başlığı düzenle"));

  if (!l.description.trim()) err("description", RESOLVE_MESSAGES.descriptionEmpty, edit("Açıklama yaz"));
  else {
    const d = resolved.errors.find((e) => e.startsWith("Açıklama"));
    if (d) err("description", d, edit("Açıklamayı düzenle"));
  }

  const priceProblem = validatePriceCents(l.price);
  if (priceProblem) err("price", priceProblem, edit("Fiyatı düzenle"));

  const noCombo =
    resolved.errors.includes(RESOLVE_MESSAGES.noEnabledProduct) ||
    (l.variations.length > 0 && !l.variations.some((v) => v.isEnabled));
  if (noCombo) err("no_combo", RESOLVE_MESSAGES.noEnabledProduct, edit("Varyasyonları düzenle"));

  if (!(l.taxonomyId ?? ctx.defaults.taxonomyId)) err("taxonomy", RESOLVE_MESSAGES.taxonomy, settings);
  if (!l.isDigital) {
    if (!(l.shippingProfileId ?? ctx.defaults.shippingProfileId)) err("shipping", RESOLVE_MESSAGES.shipping, settings);
    if (!(l.returnPolicyId ?? ctx.defaults.returnPolicyId)) err("returns", RESOLVE_MESSAGES.returns, settings);
    if (!(l.readinessStateId ?? ctx.defaults.readinessStateId)) err("readiness_state", RESOLVE_MESSAGES.readinessState, settings);
  }

  const personalizationMessages = new Set<string>();
  for (const q of l.personalization) {
    for (const issue of questionIssues(q)) {
      personalizationMessages.add(issue);
      err("personalization", issue, edit("Kişiselleştirmeyi düzenle"));
    }
  }

  const tagsProblem = validateTags(l.tags);
  if (tagsProblem) err("tags", tagsProblem, edit("Etiketleri düzenle"));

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
    if (e.startsWith("Başlık") || e.startsWith("Açıklama")) continue; // yukarida basliga/aciklamaya ozel raporlandi
    other += 1;
    err(`etsy_${other}`, e, edit("İlanı düzenle"));
  }

  // --- Uyarilar (engellemez) ---
  if (l.tags.length < READINESS_TAGS_TARGET && !tagsProblem) {
    warn("tags_few", `${l.tags.length}/${READINESS_TAGS_TARGET} etiket var; 13 etiketin tamamını kullanmak aramada görünürlüğü artırır.`, edit("Etiket ekle"));
  }
  if (l.images.length > 0 && l.images.length < READINESS_IMAGES_MIN) {
    warn("images_few", `${l.images.length} görsel var; en az ${READINESS_IMAGES_MIN} görsel önerilir.`, edit("Görsel ekle"));
  }
  if (!titleProblem && titleLen < READINESS_TITLE_MIN) {
    warn("title_short", `Başlık kısa (${titleLen} karakter); arama için ~${READINESS_TITLE_MIN}+ karakter önerilir.`, edit("Başlığı düzenle"));
  }
  if (l.description.trim() && descLen < READINESS_DESCRIPTION_MIN) {
    warn("description_short", `Açıklama kısa (${descLen} karakter); ~${READINESS_DESCRIPTION_MIN}+ karakter önerilir.`, edit("Açıklamayı düzenle"));
  }
  if (l.materials.length === 0) warn("materials", "Malzeme girilmemiş.", edit("Malzeme ekle"));
  if (!l.profileId) warn("no_profile", "İlan bir profile bağlı değil; profil değişiklikleri bu ilana yansımaz.");
  for (const w of resolved.warnings) warn("template", w, edit("Şablon kodunu düzenle"));

  if (ctx.mockupColors !== undefined) {
    const colorName = ctx.colorName ?? "Color";
    const enabledColors = [...new Set(l.variations.filter((v) => v.propertyName === colorName && v.isEnabled).map((v) => v.value))];
    const have = new Set(ctx.mockupColors.map((c) => c.toLowerCase()));
    const missing = enabledColors.filter((c) => !have.has(c.toLowerCase()));
    if (missing.length > 0) {
      const shown = missing.slice(0, 5).join(", ") + (missing.length > 5 ? ` +${missing.length - 5}` : "");
      warn("mockups_missing", `Şu renkler için üretilmiş mockup yok: ${shown}.`, { href: "/mockup", label: "Mockup üret" });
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
