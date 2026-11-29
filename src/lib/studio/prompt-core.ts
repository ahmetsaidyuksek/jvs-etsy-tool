// Tasarim prompt'lari: SAF kurallar (istemci ve sunucu ortak). Gemini'ye giden yonergeler ve gorsel prompt'u burada kurulur.

export const STYLE_OPTIONS = [
  "retro",
  "groovy 70s",
  "vintage distressed",
  "minimalist line art",
  "hand-lettered typography",
  "bold typography",
  "cute kawaii",
  "watercolor",
  "boho",
  "western",
  "y2k",
  "collegiate varsity",
  "sketch / doodle",
  "comic / cartoon",
] as const;

export const AUDIENCE_OPTIONS = ["women", "men", "unisex adults", "kids", "toddlers", "babies", "teachers", "nurses", "moms", "dads", "grandparents", "pet owners"] as const;

export const VARIANTS = ["dark", "light", "neutral"] as const;
export type Variant = (typeof VARIANTS)[number];

/** Varyant -> SKU murekkep tonu: dark = koyu murekkep (ACIK tisort), light = acik murekkep (KOYU tisort), neutral = her ikisi. */
export const VARIANT_INK: Record<Variant, "dark" | "light" | "any"> = { dark: "dark", light: "light", neutral: "any" };

/** Uretimde istenen duz zemin (sonra renk anahtariyla kaldirilir). */
export const VARIANT_BG: Record<Variant, { name: "white" | "black" | "magenta"; hex: string; rgb: [number, number, number] }> = {
  dark: { name: "white", hex: "#FFFFFF", rgb: [255, 255, 255] },
  light: { name: "black", hex: "#000000", rgb: [0, 0, 0] },
  neutral: { name: "magenta", hex: "#FF00FF", rgb: [255, 0, 255] },
};

export const ASPECT_RATIOS = ["1:1", "4:5", "3:4", "2:3", "5:4", "4:3"] as const;

export type SpecLite = {
  name: string;
  kind: "single" | "multi" | "personal";
  parts: { placement: string; note: string }[];
  fields: SpecField[];
  promptNotes: string;
  /** Ornek degerler: her set, alan yer tutucusu -> deger (ornek isimli surumler icin) */
  samples?: SpecSample[];
};

/** Kisisellestirme alani. `placeholder` tasarimda sabit yazilan yer tutucu (ornegin NAME, YEAR, CUSTOM TEXT). */
export type SpecField = { label: string; example: string; maxChars: number; required: boolean; placeholder?: string };
/** Bir ornek surum: yer tutucu -> deger */
export type SpecSample = Record<string, string>;

/** Hazir yer tutucular (dugmeyle eklenir). */
export const PLACEHOLDER_PRESETS = [
  { placeholder: "NAME", label: "Name", example: "Emma", maxChars: 12 },
  { placeholder: "YEAR", label: "Year", example: "2026", maxChars: 4 },
  { placeholder: "CUSTOM TEXT", label: "Custom text", example: "Best Mom Ever", maxChars: 20 },
  { placeholder: "DATE", label: "Date", example: "06.14.2026", maxChars: 10 },
  { placeholder: "INITIALS", label: "Initials", example: "E.J.", maxChars: 4 },
  { placeholder: "NUMBER", label: "Number", example: "23", maxChars: 3 },
] as const;

/** Alanin tasarimdaki sabit yer tutucusu: verilmisse o, yoksa etiketten (isim/ad -> NAME, yil -> YEAR, tarih -> DATE...) ya da CUSTOM TEXT. */
export function placeholderOf(f: Pick<SpecField, "label" | "placeholder">): string {
  const given = (f.placeholder ?? "").trim().toUpperCase().replace(/[^A-Z0-9 ]+/g, "").replace(/\s+/g, " ").slice(0, 24);
  if (given) return given;
  const l = f.label.toLocaleLowerCase("tr");
  if (/(isim|^ad$|ad soyad|name)/.test(l)) return "NAME";
  if (/(y[ıi]l|year)/.test(l)) return "YEAR";
  if (/(tarih|date)/.test(l)) return "DATE";
  if (/(ba[şs] harf|initial)/.test(l)) return "INITIALS";
  if (/(numara|say[ıi]|number)/.test(l)) return "NUMBER";
  return "CUSTOM TEXT";
}

/** Alanlardan benzersiz yer tutucu listesi (ayni yer tutucu iki kez gelirse 2, 3 eklenir). */
export function placeholdersOf(fields: readonly Pick<SpecField, "label" | "placeholder">[]): string[] {
  const out: string[] = [];
  for (const f of fields) {
    const base = placeholderOf(f);
    let ph = base;
    for (let i = 2; out.includes(ph); i++) ph = `${base} ${i}`;
    out.push(ph);
  }
  return out;
}

const SAMPLE_NAMES = ["Emma", "Olivia", "Liam", "Noah", "Ava", "Mia", "Lucas", "Sophia", "James", "Amelia"];
const SAMPLE_TEXTS = ["Best Mom Ever", "Mama Bear", "Team Bride", "Class of 2026", "Grandpa Squad", "Birthday Girl"];

/** Alanlara gore `n` ornek set (yer tutucu -> deger). Ilk set alanlarin kendi ornek degerleridir. Saf ve deterministik. */
export function autoSamples(fields: readonly SpecField[], n: number, year = new Date().getFullYear()): SpecSample[] {
  const phs = placeholdersOf(fields);
  const out: SpecSample[] = [];
  for (let i = 0; i < Math.max(0, Math.min(10, n)); i++) {
    const s: SpecSample = {};
    fields.forEach((f, k) => {
      const ph = phs[k];
      const kind = ph.replace(/ \d+$/, "");
      let v: string;
      if (i === 0 && f.example.trim()) v = f.example.trim();
      else if (kind === "NAME") v = SAMPLE_NAMES[(i + k) % SAMPLE_NAMES.length];
      else if (kind === "YEAR") v = String(year - (i % 4));
      else if (kind === "DATE") v = `0${1 + (i % 9)}.${10 + i}.${year}`;
      else if (kind === "INITIALS") v = `${SAMPLE_NAMES[i % SAMPLE_NAMES.length][0]}.${SAMPLE_NAMES[(i + 3) % SAMPLE_NAMES.length][0]}.`;
      else if (kind === "NUMBER") v = String(7 + i * 4);
      else v = SAMPLE_TEXTS[i % SAMPLE_TEXTS.length];
      s[ph] = v.slice(0, Math.max(1, f.maxChars));
    });
    out.push(s);
  }
  return out;
}

/** Ornek setin kisa etiketi ("Emma · 2026"). */
export const sampleLabel = (s: SpecSample): string => Object.values(s).filter(Boolean).join(" · ").slice(0, 80);

export type PromptRequest = {
  keyword: string;
  count: number;
  styles: string[];
  audience: string;
  includeText: boolean;
  textHint: string;
  notes: string;
  spec?: SpecLite | null;
};

export type PromptDraft = { title: string; prompt: string; style: string; text: string; placement: string };

/** Metin modeline sistem yonergesi: Etsy POD tisort tasarim prompt'lari. */
export const PROMPT_SYSTEM = [
  "You are an expert Etsy print-on-demand t-shirt designer and prompt engineer.",
  "You write image-generation prompts for standalone, print-ready apparel graphics (DTG/DTF), not mockups.",
  "Every prompt must describe ONLY the artwork: centered composition, flat 2D illustration or typography, crisp clean edges, limited color palette, high contrast, no t-shirt, no person wearing it, no photo background, no frame, no watermark, no signature.",
  "Prefer designs that sell on Etsy for the given niche: clear focal point, readable from a distance, giftable.",
  "If text is included, write the exact English text in double quotes and keep it short (max 6 words per line, max 3 lines), and say the lettering must be spelled exactly.",
  "Never use trademarked characters, brand logos, celebrity likenesses or copyrighted phrases.",
  "Vary the concepts: different layouts, motifs and styles; do not repeat the same idea.",
  "Answer ONLY with a JSON array of objects: {\"title\": short English name (max 6 words), \"prompt\": the image prompt (60-140 words), \"style\": style label, \"text\": exact text in the design or empty string, \"placement\": front|back|sleeve|pocket}.",
].join("\n");

/** Kullanici mesaji (talep). */
export function buildPromptUser(r: PromptRequest): string {
  const lines = [
    `Niche / keyword: ${r.keyword.trim()}`,
    `Number of distinct design prompts: ${Math.max(1, Math.min(20, Math.round(r.count)))}`,
    r.styles.length ? `Preferred styles (mix them): ${r.styles.join(", ")}` : "Styles: choose what sells best for this niche, mix several.",
    r.audience ? `Target buyer: ${r.audience}` : "",
    r.includeText ? `Designs should include short text/typography.${r.textHint.trim() ? ` Text ideas: ${r.textHint.trim()}` : ""}` : "Designs must be purely graphic with NO text.",
    r.notes.trim() ? `Extra notes: ${r.notes.trim()}` : "",
  ];
  const s = r.spec;
  if (s) {
    if (s.kind === "multi" && s.parts.length > 0) {
      lines.push(`This is a coordinated multi-placement set "${s.name}". For EACH concept, return one prompt per placement, all sharing the same motif and palette: ${s.parts.map((p) => `${p.placement}${p.note ? ` (${p.note})` : ""}`).join("; ")}. Use the same title for all parts of a concept.`);
    }
    if (s.kind === "personal" && s.fields.length > 0) {
      const phs = placeholdersOf(s.fields);
      lines.push(
        [
          `These designs are PERSONALIZABLE TEMPLATES ("${s.name}"). Each customizable element must be rendered as a FIXED uppercase placeholder token, spelled exactly: ${s.fields.map((f, i) => `${phs[i]} (${f.label}, buyer types up to ${f.maxChars} characters)`).join("; ")}.`,
          "Never invent real names, years or wording for these elements; write the placeholder tokens literally.",
          "Give each placeholder its own clean, uncluttered area with a single consistent, highly legible font, sized so the longest allowed value still fits; never overlap placeholders with artwork.",
          `Any other text in the design must be fixed text that stays the same for every buyer. Put the full design text, including the placeholder tokens, in the "text" field (e.g. "${phs.join(" ")}").`,
        ].join(" "),
      );
    }
    if (s.promptNotes.trim()) lines.push(`Set notes: ${s.promptNotes.trim()}`);
  }
  return lines.filter(Boolean).join("\n");
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Modelin JSON yanitini prompt taslaklarina cevirir (bozuk/eksik ogeler atlanir). Kod blogu icinde gelse de okunur. */
export function parsePromptDrafts(raw: string): PromptDraft[] {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const out: PromptDraft[] = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const prompt = clean(o.prompt, 2000);
    if (prompt.length < 15) continue;
    const placement = clean(o.placement, 20).toLowerCase();
    out.push({
      title: clean(o.title, 80) || prompt.split(" ").slice(0, 5).join(" "),
      prompt,
      style: clean(o.style, 60),
      text: clean(o.text, 200),
      placement: ["front", "back", "sleeve", "pocket"].includes(placement) ? placement : "front",
    });
  }
  return out.slice(0, 40);
}

/** Gorsel modeline giden son prompt: tasarim + baski kurallari + varyant renkleri + duz zemin. */
export function imagePrompt(base: string, variant: Variant, text: string, placeholders: readonly string[] = []): string {
  const bg = VARIANT_BG[variant];
  const ink =
    variant === "dark"
      ? "Use DARK and saturated ink colors (black, charcoal, navy, deep reds/greens) that print well on LIGHT colored shirts. Do not use pure white in the artwork."
      : variant === "light"
        ? "Use LIGHT ink colors (white, cream, pastels, light neon) that print well on DARK colored shirts. Do not use pure black in the artwork."
        : "Use mid-tone colors with a thin outline so the artwork reads on both light and dark shirts. Do not use magenta.";
  return [
    base.trim(),
    text ? `Text in the design, spelled exactly: "${text}".` : "",
    placeholders.length
      ? `This is a personalizable template: render the placeholder tokens ${placeholders.map((p) => `"${p}"`).join(", ")} literally in uppercase, each in its own clear area with one legible font; they will be replaced with buyer text later.`
      : "",
    "Print-ready t-shirt graphic: flat 2D artwork only, centered, isolated, generous empty margin around it, crisp clean edges, no gradients fading into the background, no drop shadow on the background, no t-shirt, no mockup, no frame, no watermark.",
    ink,
    `The ENTIRE background must be one perfectly flat solid color ${bg.hex} (${bg.name}) with no texture, noise, vignette or lighting.`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Var olan tasarimdan baska varyant (ayni tasarim, farkli murekkep tonu ve zemin). */
export function variantEditPrompt(variant: Variant, placeholders: readonly string[] = []): string {
  const bg = VARIANT_BG[variant];
  const what =
    variant === "dark"
      ? "for LIGHT colored shirts: recolor the artwork with dark, saturated inks (no pure white)"
      : variant === "light"
        ? "for DARK colored shirts: recolor the artwork with light inks such as white, cream and pastels (no pure black)"
        : "for both light and dark shirts: recolor with mid-tone colors and a thin outline (no magenta)";
  const keep = placeholders.length ? ` Keep the placeholder tokens ${placeholders.map((p) => `"${p}"`).join(", ")} exactly as written, in the same font, size and position.` : "";
  return `Recreate this exact same t-shirt design (same composition, shapes, text and spelling) ${what}. Keep it flat 2D and print-ready.${keep} Replace the background with one perfectly flat solid ${bg.hex} (${bg.name}) color with no texture or shadow.`;
}

/** Sablondaki yer tutuculari ornek degerlerle degistiren duzenleme (font, boyut, renk, konum ve zemin ayni kalir). */
export function sampleEditPrompt(sample: SpecSample, variant: Variant): string {
  const bg = VARIANT_BG[variant];
  const pairs = Object.entries(sample)
    .filter(([, v]) => v.trim())
    .map(([ph, v]) => `"${ph}" -> "${v}"`)
    .join(", ");
  return `Edit this t-shirt design: replace the placeholder text exactly as follows: ${pairs}. Spell the new text exactly, use the same font, weight, size, color, alignment and position as the placeholder it replaces (shrink slightly only if needed to fit). Keep every other element pixel-identical and keep the background a perfectly flat solid ${bg.hex} (${bg.name}).`;
}

/** Etsy kisisellestirme talimati (alici icin) alanlardan. */
export function personalizationInstructions(fields: SpecLite["fields"]): string {
  if (fields.length === 0) return "";
  const lines = fields.map((f) => `${f.label}${f.required ? "" : " (optional)"}: max ${f.maxChars} characters${f.example ? ` (e.g. ${f.example})` : ""}`);
  return ["Please enter:", ...lines.map((l) => `- ${l}`)].join("\n").slice(0, 1024);
}
