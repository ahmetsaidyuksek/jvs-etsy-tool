// Kisisellestirme (personalization) modeli. Client ve server tarafinda kullanilir; "server-only" icermez.
//
// Etsy dokumani (OpenAPI 3.0.0, updateListingPersonalization):
//   POST /v3/application/shops/{shop_id}/listings/{listing_id}/personalization?supports_multiple_personalization_questions=true
//   - en fazla 5 soru; tipler: text_input | dropdown | unlabeled_upload | labeled_upload
//   - question_text 1-45 karakter; dropdown icin "instructions" yasak; dropdown secenek etiketi <= 20,
//     labeled_upload etiketi <= 45 karakter; labeled_upload'ta max_allowed_files = secenek sayisi (>= 2)
//   - listede en fazla bir yukleme (upload) sorusu olabilir
//   - TODO(verify): OpenAPI aciklamasi "su an yalnizca tek bir text_input sorusu destekleniyor" der; coklu soru
//     / yeni tipler Etsy'de kademeli aciliyor. Yerelde hepsi saklanir; gonderim yazma kilidi acilinca denenir.
//   - Eski alanlar (personalization_is_required / _char_count_max / _instructions) kullanimdan kalkti (migration rehberi).
import { z } from "zod";
import {
  DROPDOWN_LABEL_MAX,
  DROPDOWN_OPTIONS_MAX,
  INSTRUCTIONS_MAX,
  QUESTIONS_MAX,
  QUESTION_TEXT_MAX,
  TEXT_CHARS_MAX,
  charCount,
  validateDropdownOptions,
  validateInstructions,
  validateQuestionText,
  validateTextCharLimit,
} from "@/lib/etsy/limits";

export const PERSONALIZATION_QUESTION_TYPES = ["text_input", "dropdown", "unlabeled_upload", "labeled_upload"] as const;
export type PersonalizationQuestionType = (typeof PERSONALIZATION_QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<PersonalizationQuestionType, string> = {
  text_input: "Metin kutusu",
  dropdown: "Açılır liste",
  unlabeled_upload: "Dosya yükleme",
  labeled_upload: "Etiketli dosya yükleme",
};

/** Etsy: ilan basina en fazla 5 soru. */
export const MAX_PERSONALIZATION_QUESTIONS = QUESTIONS_MAX;
/** Profildeki ek sorular: 1 soru ana metin kutusuna, 1 soru otomatik "Design" listesine ayrilir. */
export const MAX_EXTRA_QUESTIONS = 3;
export { QUESTION_TEXT_MAX, INSTRUCTIONS_MAX, DROPDOWN_LABEL_MAX, DROPDOWN_OPTIONS_MAX };
export const TEXT_CHAR_LIMIT_MAX = TEXT_CHARS_MAX;
export const DEFAULT_TEXT_CHAR_LIMIT = 256;
export const UPLOAD_LABEL_MAX = 45;
export const MAX_UPLOAD_FILES = 10;
export const PRIMARY_QUESTION_TEXT = "Personalization";
export const DESIGN_QUESTION_TEXT = "Design";

export type PersonalizationQuestion = {
  type: PersonalizationQuestionType;
  text: string;
  instructions: string;
  required: boolean;
  /** text_input */
  maxChars: number | null;
  /** unlabeled_upload / labeled_upload */
  maxFiles: number | null;
  /** dropdown secenekleri / labeled_upload etiketleri */
  options: string[];
};

export type PersonalizationConfig = {
  enabled: boolean;
  /** Ana metin kutusu zorunlu mu */
  required: boolean;
  /** Ana metin kutusu alici yonergesi */
  instructions: string;
  /** Ana metin kutusu karakter siniri */
  charLimit: number;
  questions: PersonalizationQuestion[];
};

export const EMPTY_PERSONALIZATION: PersonalizationConfig = {
  enabled: false,
  required: false,
  instructions: "",
  charLimit: DEFAULT_TEXT_CHAR_LIMIT,
  questions: [],
};

export function emptyQuestion(type: PersonalizationQuestionType = "text_input"): PersonalizationQuestion {
  return {
    type,
    text: "",
    instructions: "",
    required: false,
    maxChars: type === "text_input" ? DEFAULT_TEXT_CHAR_LIMIT : null,
    maxFiles: type === "unlabeled_upload" ? 1 : type === "labeled_upload" ? 2 : null,
    options: type === "dropdown" ? ["", ""] : type === "labeled_upload" ? ["", ""] : [],
  };
}

// --- Dogrulama ----------------------------------------------------------------

// Yapisal sema: yalnizca sekil. Veritabanindan okurken kullanilir ki Etsy kurallarina uymayan eski veri
// sessizce silinmesin; kurallar asagidaki siki semalarda ve formda gosterilir.
const questionShape = z.object({
  type: z.enum(PERSONALIZATION_QUESTION_TYPES, "Geçersiz soru tipi"),
  text: z.string().trim(),
  instructions: z.string().trim().default(""),
  required: z.boolean().default(false),
  maxChars: z.number().int().nullable().default(null),
  maxFiles: z.number().int().nullable().default(null),
  options: z.array(z.string().trim()).default([]),
});

/** Tek sorunun Etsy kurallarina gore hata listesi (bos = gecerli). Form ve zod ayni kurali kullanir. */
export function questionIssues(q: PersonalizationQuestion): string[] {
  const out: string[] = [];
  const who = q.text.trim() ? `"${q.text.trim()}": ` : "";
  const push = (e: string | null) => {
    if (e) out.push(who + e);
  };
  push(validateQuestionText(q.text));
  push(validateInstructions(q.instructions));
  if (q.type === "text_input") {
    if (q.maxChars == null) out.push(`${who}karakter sınırı gerekli`);
    else push(validateTextCharLimit(q.maxChars));
  }
  if (q.type === "dropdown") {
    if (q.instructions) out.push(`${who}açılır liste sorularında yönerge olamaz (Etsy)`);
    push(validateDropdownOptions(q.options));
  }
  if (q.type === "unlabeled_upload") {
    if (q.maxFiles == null) out.push(`${who}dosya sayısı gerekli`);
    else if (q.maxFiles < 1 || q.maxFiles > MAX_UPLOAD_FILES) out.push(`${who}dosya sayısı en fazla ${MAX_UPLOAD_FILES}`);
  }
  if (q.type === "labeled_upload") {
    if (q.options.length < 2) out.push(`${who}etiketli yüklemede en az 2 etiket olmalı`);
    if (q.maxFiles !== q.options.length) out.push(`${who}dosya sayısı etiket sayısına eşit olmalı`);
    if (q.options.some((o) => !o.trim())) out.push(`${who}etiket boş olamaz`);
    if (q.options.some((o) => charCount(o) > UPLOAD_LABEL_MAX)) out.push(`${who}etiket en fazla ${UPLOAD_LABEL_MAX} karakter`);
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length) out.push(`${who}etiketler benzersiz olmalı`);
  }
  return out;
}

export const personalizationQuestionSchema = questionShape.superRefine((q, ctx) => {
  for (const message of questionIssues(q as PersonalizationQuestion)) ctx.addIssue({ code: "custom", message });
});

function uploadCount(questions: { type: string }[]): number {
  return questions.filter((q) => q.type === "unlabeled_upload" || q.type === "labeled_upload").length;
}

const configShape = z.object({
  enabled: z.boolean().default(false),
  required: z.boolean().default(false),
  instructions: z.string().trim().default(""),
  charLimit: z.number().int().default(DEFAULT_TEXT_CHAR_LIMIT),
  questions: z.array(questionShape).default([]),
});

/** Ana kutu ayarlarinin hata listesi (duz liste; formda gosterilir). */
export function configIssues(c: { enabled: boolean; instructions: string; charLimit: number; questions: PersonalizationQuestion[] }): string[] {
  const out: string[] = [];
  if (!c.enabled) return out;
  const ins = validateInstructions(c.instructions);
  if (ins) out.push(ins);
  const lim = validateTextCharLimit(c.charLimit);
  if (lim) out.push(lim);
  if (c.questions.length > MAX_EXTRA_QUESTIONS) {
    out.push(`En fazla ${MAX_EXTRA_QUESTIONS} ek soru (ana kutu ve tasarım listesi için yer ayrılır; Etsy sınırı ${MAX_PERSONALIZATION_QUESTIONS})`);
  }
  if (uploadCount(c.questions) > 1) out.push("Etsy: ilanda en fazla bir dosya yükleme sorusu olabilir");
  return out;
}

export const personalizationConfigSchema = configShape.superRefine((c, ctx) => {
  for (const message of configIssues(c as PersonalizationConfig)) ctx.addIssue({ code: "custom", message, path: ["questions"] });
  c.questions.forEach((q, i) => {
    for (const message of questionIssues(q as PersonalizationQuestion)) ctx.addIssue({ code: "custom", message, path: ["questions", i] });
  });
});

export type PersonalizationConfigInput = z.input<typeof personalizationConfigSchema>;

/**
 * Veritabani JSON'unu okur. Yalnizca SEKLE bakar (Etsy kurallari degil): kurala uymayan eski veri
 * kaybolmaz, formda kirmizi hatayla gorunur ve kullanici duzeltir. Sekli bozuksa kapali ayar doner.
 */
export function parsePersonalizationConfig(json: string | null | undefined): PersonalizationConfig {
  if (!json) return { ...EMPTY_PERSONALIZATION };
  try {
    const parsed = configShape.safeParse(JSON.parse(json));
    return parsed.success ? (parsed.data as PersonalizationConfig) : { ...EMPTY_PERSONALIZATION };
  } catch {
    return { ...EMPTY_PERSONALIZATION };
  }
}

// --- Ilan sorulari -----------------------------------------------------------------

/** Ilan duzeyinde tek bir sorunun saklanan hali (profildeki soruyla ayni sekil). */
export type ListingQuestion = PersonalizationQuestion;

export const listingQuestionsSchema = z
  .array(personalizationQuestionSchema)
  .max(MAX_PERSONALIZATION_QUESTIONS, `Etsy en fazla ${MAX_PERSONALIZATION_QUESTIONS} kişiselleştirme sorusuna izin verir`)
  .refine((qs) => uploadCount(qs) <= 1, "Etsy: ilanda en fazla bir dosya yükleme sorusu olabilir");

/** Veritabanindan okur (yalnizca sekil kontrolu; kurallar formda dogrulanir). */
export function parseListingQuestions(json: string | null | undefined): ListingQuestion[] {
  if (!json) return [];
  try {
    const parsed = z.array(questionShape).safeParse(JSON.parse(json));
    return parsed.success ? (parsed.data as ListingQuestion[]) : [];
  } catch {
    return [];
  }
}

/** Seçenekleri "Design 1".."Design N" olan, zorunlu tasarim listesi. */
export function designQuestion(designCount: number): PersonalizationQuestion {
  return {
    type: "dropdown",
    text: DESIGN_QUESTION_TEXT,
    instructions: "",
    required: true,
    maxChars: null,
    maxFiles: null,
    options: Array.from({ length: designCount }, (_, i) => `Design ${i + 1}`),
  };
}

/**
 * Profil ayarindan ilanin nihai soru listesi:
 * [ana metin kutusu (acikse)] + ek sorular + [tasarim listesi (SKU'da >1 tasarim varsa)].
 */
export function resolveListingQuestions(cfg: PersonalizationConfig, designCount: number): PersonalizationQuestion[] {
  const out: PersonalizationQuestion[] = [];
  if (cfg.enabled) {
    out.push({
      type: "text_input",
      text: PRIMARY_QUESTION_TEXT,
      instructions: cfg.instructions,
      required: cfg.required,
      maxChars: cfg.charLimit,
      maxFiles: null,
      options: [],
    });
    out.push(...cfg.questions);
  }
  if (designCount > 1) out.push(designQuestion(designCount));
  return out;
}

// --- Etsy govdeleri -----------------------------------------------------------------

export type EtsyPersonalizationQuestionBody = {
  question_text: string;
  instructions?: string;
  question_type: PersonalizationQuestionType;
  required: boolean;
  max_allowed_characters?: number;
  max_allowed_files?: number;
  options?: { label: string }[];
};

/** updateListingPersonalization govdesi. Dropdown'da "instructions" gonderilmez. */
export function toEtsyQuestions(questions: PersonalizationQuestion[]): EtsyPersonalizationQuestionBody[] {
  return questions.map((q) => {
    const body: EtsyPersonalizationQuestionBody = {
      question_text: q.text,
      question_type: q.type,
      required: q.required,
    };
    if (q.instructions && q.type !== "dropdown") body.instructions = q.instructions;
    if (q.type === "text_input" && q.maxChars != null) body.max_allowed_characters = q.maxChars;
    if ((q.type === "unlabeled_upload" || q.type === "labeled_upload") && q.maxFiles != null) {
      body.max_allowed_files = q.maxFiles;
    }
    if (q.type === "dropdown" || q.type === "labeled_upload") body.options = q.options.map((label) => ({ label }));
    return body;
  });
}

export type LegacyPersonalizationFields = {
  is_personalizable: boolean;
  personalization_is_required?: boolean;
  personalization_char_count_max?: number;
  personalization_instructions?: string;
};

/**
 * Eski tek-alanli kisisellestirme: ilk metin kutusu sorusu eski alanlara esler. Dropdown/yukleme
 * sorulari eski alanlarla temsil EDILEMEZ (yalnizca is_personalizable=true gider).
 * TODO(verify): eski alanlar Etsy'de kullanimdan kalkti ve olusturma/guncellemede hata verebilir.
 */
export function toLegacyPersonalization(questions: PersonalizationQuestion[]): LegacyPersonalizationFields | null {
  if (questions.length === 0) return null;
  const first = questions.find((q) => q.type === "text_input");
  if (!first) return { is_personalizable: true };
  const out: LegacyPersonalizationFields = {
    is_personalizable: true,
    personalization_is_required: first.required,
  };
  if (first.maxChars != null) out.personalization_char_count_max = first.maxChars;
  if (first.instructions) out.personalization_instructions = first.instructions;
  return out;
}

/** Profil/ilan icin kisa Turkce ozet (listelerde gosterilir). */
export function describeQuestions(questions: PersonalizationQuestion[]): string {
  if (questions.length === 0) return "Yok";
  return questions.map((q) => `${q.text} (${QUESTION_TYPE_LABELS[q.type]})`).join(", ");
}
