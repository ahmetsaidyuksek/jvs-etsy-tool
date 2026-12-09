// Set / kisisellestirme tanimlari: SAF kurallar (istemci ve sunucu ortak).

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


/** Etsy kisisellestirme talimati (alici icin) alanlardan. */
export function personalizationInstructions(fields: SpecLite["fields"]): string {
  if (fields.length === 0) return "";
  const lines = fields.map((f) => `${f.label}${f.required ? "" : " (optional)"}: max ${f.maxChars} characters${f.example ? ` (e.g. ${f.example})` : ""}`);
  return ["Please enter:", ...lines.map((l) => `- ${l}`)].join("\n").slice(0, 1024);
}
