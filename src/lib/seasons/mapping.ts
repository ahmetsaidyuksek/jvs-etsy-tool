// Bolum <-> sezon eslesmesi (Setting tablosunda JSON, anahtar `section_seasons`) ve ada/koda gore otomatik oneri. SAF modul.
import { SEASONS, isSeasonKey, type SeasonKey } from "./calendar";

export const SECTION_SEASONS_KEY = "section_seasons";
/** Kullanici bir bolumu bilerek hicbir sezona baglamadiysa saklanan deger (otomatik oneri uygulanmaz). */
export const NO_SEASON = "none";

export type SectionSeasonMap = Record<string, SeasonKey | typeof NO_SEASON>;

/** Ada gore tahmin icin anahtar sozcukler/deyimler (kucuk harf, aksansiz; tam sozcuk olarak aranir). */
const NAME_KEYWORDS: Record<SeasonKey, string[]> = {
  newYear: ["new year", "new years", "newyear", "nye", "yilbasi", "neujahr", "silvester"],
  superBowl: ["super bowl", "superbowl", "football", "game day", "gameday"],
  valentines: ["valentine", "valentines", "galentine", "galentines", "sevgililer", "valentinstag"],
  stPatricks: ["st patrick", "st patricks", "saint patrick", "st pat", "patrick", "irish", "shamrock", "lucky"],
  easter: ["easter", "bunny", "paskalya", "ostern"],
  teacherWeek: ["teacher", "teachers", "ogretmen", "lehrer"],
  mothersDay: ["mother", "mothers", "mom", "mama", "anneler", "muttertag"],
  graduation: ["graduation", "graduate", "grad", "senior", "mezuniyet", "abschluss"],
  memorialDay: ["memorial", "veteran", "veterans", "military", "anma"],
  pride: ["pride", "lgbt", "lgbtq", "rainbow", "onur"],
  fathersDay: ["father", "fathers", "dad", "papa", "babalar", "vatertag"],
  july4: ["4th of july", "fourth of july", "july 4", "july4", "independence", "patriot", "patriotic", "usa", "america", "american", "freedom"],
  backToSchool: ["back to school", "backtoschool", "school", "okul", "schule", "kindergarten"],
  laborDay: ["labor day", "labour day", "isci"],
  halloween: ["halloween", "spooky", "witch", "ghost", "pumpkin", "cadilar"],
  thanksgiving: ["thanksgiving", "turkey", "sukran", "erntedank", "fall", "autumn", "harvest"],
  blackFriday: ["black friday", "blackfriday", "cyber monday", "cybermonday", "cyber"],
  christmas: ["christmas", "xmas", "noel", "santa", "winter", "holiday", "holidays", "weihnachten", "navidad"],
};

/** Bolum kodu (tam esitlik, kucuk harf) -> sezon. Ornek: HAL, CHR, XMS, VAL. */
const CODE_KEYWORDS: Record<string, SeasonKey> = {
  hal: "halloween",
  hlw: "halloween",
  hwn: "halloween",
  chr: "christmas",
  xms: "christmas",
  xma: "christmas",
  xmas: "christmas",
  noe: "christmas",
  val: "valentines",
  vday: "valentines",
  stp: "stPatricks",
  pat: "stPatricks",
  eas: "easter",
  est: "easter",
  mom: "mothersDay",
  mot: "mothersDay",
  dad: "fathersDay",
  fat: "fathersDay",
  gra: "graduation",
  grd: "graduation",
  j4: "july4",
  jul: "july4",
  usa: "july4",
  bts: "backToSchool",
  sch: "backToSchool",
  tgv: "thanksgiving",
  thx: "thanksgiving",
  tha: "thanksgiving",
  bf: "blackFriday",
  nye: "newYear",
  nyr: "newYear",
  pri: "pride",
  tch: "teacherWeek",
  tea: "teacherWeek",
  sup: "superBowl",
  mem: "memorialDay",
  lab: "laborDay",
};

/** Turkce harfleri ve aksanlari sadelestirir, kucultur, harf/rakam disini bosluga cevirir. */
export function normalizeText(s: string): string {
  return s
    .replace(/İ/g, "i")
    .toLowerCase()
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Bolum adindan/kodundan sezon tahmini; bulunamazsa null. Once kod (tam esitlik), sonra ad (tam sozcuk/deyim; en uzun eslesen kazanir). */
export function suggestSeason(name: string, code: string): SeasonKey | null {
  const byCode = CODE_KEYWORDS[normalizeText(code)];
  if (byCode) return byCode;
  const text = ` ${normalizeText(name)} `;
  if (text.trim() === "") return null;
  let best: { key: SeasonKey; len: number } | null = null;
  for (const def of SEASONS) {
    for (const kw of NAME_KEYWORDS[def.key]) {
      if (text.includes(` ${kw} `) && (!best || kw.length > best.len)) best = { key: def.key, len: kw.length };
    }
  }
  return best?.key ?? null;
}

/** Saklanan JSON'u guvenle okur (bozuk/bilinmeyen degerler atilir). */
export function parseSectionSeasons(json: string | null | undefined): SectionSeasonMap {
  if (!json) return {};
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: SectionSeasonMap = {};
    for (const [id, val] of Object.entries(v as Record<string, unknown>)) {
      if (val === NO_SEASON) out[id] = NO_SEASON;
      else if (isSeasonKey(val)) out[id] = val;
    }
    return out;
  } catch {
    return {};
  }
}

export const serializeSectionSeasons = (m: SectionSeasonMap): string => JSON.stringify(m);

type SectionLike = { id: string; name: string; code: string };

/** Bolumun gecerli sezonu: kullanicinin secimi, yoksa otomatik oneri; "none" = bilerek baglanmamis. */
export function effectiveSeason(map: SectionSeasonMap, section: SectionLike): { key: SeasonKey | null; source: "manual" | "auto" | "none" } {
  const stored = map[section.id];
  if (stored === NO_SEASON) return { key: null, source: "manual" };
  if (stored) return { key: stored, source: "manual" };
  const guess = suggestSeason(section.name, section.code);
  return { key: guess, source: guess ? "auto" : "none" };
}

/** Sezon -> baglanan bolum kimlikleri (gecerli eslesmeye gore). */
export function sectionsBySeason(map: SectionSeasonMap, sections: readonly SectionLike[]): Map<SeasonKey, string[]> {
  const out = new Map<SeasonKey, string[]>();
  for (const s of sections) {
    const { key } = effectiveSeason(map, s);
    if (!key) continue;
    out.set(key, [...(out.get(key) ?? []), s.id]);
  }
  return out;
}

/** Eslesmeyi bir bolum icin gunceller (yeni nesne doner). value null = otomatik onerilene don (kaydi sil). */
export function setSectionSeason(map: SectionSeasonMap, sectionId: string, value: SeasonKey | typeof NO_SEASON | null): SectionSeasonMap {
  const next = { ...map };
  if (value === null) delete next[sectionId];
  else next[sectionId] = value;
  return next;
}
