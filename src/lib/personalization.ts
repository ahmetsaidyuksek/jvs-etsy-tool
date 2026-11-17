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

export const PERSONALIZATION_QUESTION_TYPES = ["text_input", "dropdown", "unlabeled_upload", "labeled_upload"] as const;
export type PersonalizationQuestionType = (typeof PERSONALIZATION_QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<PersonalizationQuestionType, string> = {
  text_input: "Metin kutusu",
  dropdown: "Açılır liste",
  unlabeled_upload: "Dosya yükleme",
  labeled_upload: "Etiketli dosya yükleme",
};

/** Etsy: ilan basina en fazla 5 soru. */
export const MAX_PERSONALIZATION_QUESTIONS = 5;
/** Profildeki ek sorular: 1 soru ana metin kutusuna, 1 soru otomatik "Design" listesine ayrilir. */
export const MAX_EXTRA_QUESTIONS = 3;
export const QUESTION_TEXT_MAX = 45;
export const INSTRUCTIONS_MAX = 120; // TODO(verify): Etsy migration rehberi 120 karakter diyor
export const TEXT_CHAR_LIMIT_MAX = 1024;
export const DEFAULT_TEXT_CHAR_LIMIT = 256;
export const DROPDOWN_LABEL_MAX = 20;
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

export const personalizationQuestionSchema = z
  .object({
    type: z.enum(PERSONALIZATION_QUESTION_TYPES, "Geçersiz soru tipi"),
    text: z.string().trim().min(1, "Soru metni boş olamaz").max(QUESTION_TEXT_MAX, `Soru metni en fazla ${QUESTION_TEXT_MAX} karakter`),
    instructions: z.string().trim().max(INSTRUCTIONS_MAX, `Yönerge en fazla ${INSTRUCTIONS_MAX} karakter`).default(""),
    required: z.boolean().default(false),
    maxChars: z.number().int().min(1).max(TEXT_CHAR_LIMIT_MAX, `Karakter sınırı en fazla ${TEXT_CHAR_LIMIT_MAX}`).nullable().default(null),
    maxFiles: z.number().int().min(1).max(MAX_UPLOAD_FILES, `Dosya sayısı en fazla ${MAX_UPLOAD_FILES}`).nullable().default(null),
    options: z.array(z.string().trim().min(1, "Seçenek boş olamaz")).max(50).default([]),
  })
  .superRefine((q, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (q.type === "text_input" && q.maxChars == null) issue(`"${q.text}": karakter sınırı gerekli`);
    if (q.type === "dropdown") {
      if (q.instructions) issue(`"${q.text}": açılır liste sorularında yönerge olamaz (Etsy)`);
      if (q.options.length < 2) issue(`"${q.text}": açılır liste en az 2 seçenek içermeli`);
      if (q.options.some((o) => o.length > DROPDOWN_LABEL_MAX)) {
        issue(`"${q.text}": seçenek etiketi en fazla ${DROPDOWN_LABEL_MAX} karakter (Etsy)`);
      }
    }
    if (q.type === "unlabeled_upload" && q.maxFiles == null) issue(`"${q.text}": dosya sayısı gerekli`);
    if (q.type === "labeled_upload") {
      if (q.options.length < 2) issue(`"${q.text}": etiketli yüklemede en az 2 etiket olmalı`);
      if (q.maxFiles !== q.options.length) issue(`"${q.text}": dosya sayısı etiket sayısına eşit olmalı`);
      if (q.options.some((o) => o.length > UPLOAD_LABEL_MAX)) issue(`"${q.text}": etiket en fazla ${UPLOAD_LABEL_MAX} karakter`);
    }
    if (new Set(q.options.map((o) => o.toLowerCase())).size !== q.options.length) {
      issue(`"${q.text}": seçenekler benzersiz olmalı`);
    }
  });

function uploadCount(questions: { type: string }[]): number {
  return questions.filter((q) => q.type === "unlabeled_upload" || q.type === "labeled_upload").length;
}

export const personalizationConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    required: z.boolean().default(false),
    instructions: z.string().trim().max(INSTRUCTIONS_MAX, `Yönerge en fazla ${INSTRUCTIONS_MAX} karakter`).default(""),
    charLimit: z
      .number("Karakter sınırı sayı olmalı")
      .int("Karakter sınırı tam sayı olmalı")
      .min(1, "Karakter sınırı en az 1")
      .max(TEXT_CHAR_LIMIT_MAX, `Karakter sınırı en fazla ${TEXT_CHAR_LIMIT_MAX}`)
      .default(DEFAULT_TEXT_CHAR_LIMIT),
    questions: z
      .array(personalizationQuestionSchema)
      .max(MAX_EXTRA_QUESTIONS, `En fazla ${MAX_EXTRA_QUESTIONS} ek soru (ana kutu ve tasarım listesi için yer ayrılır; Etsy sınırı ${MAX_PERSONALIZATION_QUESTIONS})`)
      .default([]),
  })
  .refine((c) => uploadCount(c.questions) <= 1, { message: "Etsy: ilanda en fazla bir dosya yükleme sorusu olabilir", path: ["questions"] });

export type PersonalizationConfigInput = z.input<typeof personalizationConfigSchema>;

/** Veritabani JSON'unu guvenle okur; bozuksa kapali ayar doner. */
export function parsePersonalizationConfig(json: string | null | undefined): PersonalizationConfig {
  if (!json) return { ...EMPTY_PERSONALIZATION };
  try {
    const parsed = personalizationConfigSchema.safeParse(JSON.parse(json));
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

export function parseListingQuestions(json: string | null | undefined): ListingQuestion[] {
  if (!json) return [];
  try {
    const parsed = listingQuestionsSchema.safeParse(JSON.parse(json));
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
