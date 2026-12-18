// Ilan cevirisinin profil sablonlarindan cozulmesi ve Etsy yuk/istek kurulumu. SAF; "server-only" yok.
import { validateTag, validateTitle, validateDescription, TAGS_MAX } from "@/lib/etsy/limits";
import { buildTemplateContext, resolveTemplate, unknownCodeWarning, type TemplateExtra, type TemplateListingData } from "@/lib/templates/listing-template";

export type ProfileTranslationTemplate = { language: string; title: string | null; description: string; tags: string[] };

export type ResolvedTranslation = {
  title: string;
  description: string;
  tags: string[];
  /** Ceviri basligi sablonu bos oldugundan ana (cozulmus) baslik kullanildi */
  titleFromMain: boolean;
  warnings: string[];
};

/**
 * Profil dil sablonunu ilan verisiyle cozer (ana metinle ayni kod cozumleyici). Baslik sablonu bos ise cozulmus ANA baslik kullanilir.
 * `{title}` aciklamada cozulmus ceviri basligini verir. Etiketler sablon kodu icermez; yinelenenler elenir, en fazla 13 tutulur.
 */
export function resolveTranslationFromProfile(
  tpl: ProfileTranslationTemplate,
  l: TemplateListingData,
  mainResolvedTitle: string,
  extra: TemplateExtra = {},
): ResolvedTranslation {
  const ctx = buildTemplateContext(l, extra);
  const warnings: string[] = [];
  const titleTpl = (tpl.title ?? "").trim();
  const titleRes = titleTpl ? resolveTemplate(titleTpl, { ...ctx, title: "" }) : null;
  const title = titleRes ? titleRes.text : mainResolvedTitle;
  const desc = resolveTemplate(tpl.description, { ...ctx, title });
  for (const c of new Set([...(titleRes?.unknown ?? []), ...desc.unknown])) warnings.push(unknownCodeWarning(c));
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of tpl.tags) {
    const tag = raw.trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return { title, description: desc.text, tags: tags.slice(0, TAGS_MAX), titleFromMain: !titleRes, warnings };
}

export type TranslationInput = { title: string; description: string; tags: string[] };

/** Etsy'ye gonderilebilir mi? Hata metinleri dondurur (bos = gecerli). */
export function validateTranslation(tr: TranslationInput): string[] {
  const errors: string[] = [];
  if (!tr.title.trim()) errors.push("Translation title required.");
  else {
    const e = validateTitle(tr.title);
    if (e) errors.push(e);
  }
  if (!tr.description.trim()) errors.push("Translation description required.");
  else {
    const e = validateDescription(tr.description);
    if (e) errors.push(e);
  }
  if (tr.tags.length > TAGS_MAX) errors.push(`En fazla ${TAGS_MAX} etiket olabilir.`);
  for (const tag of tr.tags) {
    const e = validateTag(tag);
    if (e) errors.push(e);
  }
  return errors;
}
