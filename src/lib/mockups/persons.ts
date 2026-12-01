// Cok kisili mockup'lar (aile, cift, gelin/nedime, grup/crew): baski kutusu bir KISIYE aittir; tasarimlar kisiye gore
// farkli olabilir (SkuDesign.person). SAF modul; kimlikler sabit, ekranda ctlg.person.* ile cevrilir.

export const PERSONS = ["dad", "mom", "girl", "boy", "baby_girl", "baby_boy", "man", "woman", "bride", "maid_of_honor", "bridesmaid", "groom", "p1", "p2", "p3", "p4", "p5", "p6"] as const;
export type Person = (typeof PERSONS)[number];
export const isPerson = (v: unknown): v is Person => typeof v === "string" && (PERSONS as readonly string[]).includes(v);

export const PERSON_SETS = {
  family: ["dad", "mom", "girl", "boy", "baby_girl", "baby_boy"],
  couple: ["man", "woman"],
  bridal: ["bride", "maid_of_honor", "bridesmaid", "groom"],
  group: ["p1", "p2", "p3", "p4", "p5", "p6"],
} as const satisfies Record<string, readonly Person[]>;
export type PersonSet = keyof typeof PERSON_SETS;

/** Mockup kategorilerinden (serbest metin) kisi kumesi: Aile -> anne/baba/cocuklar, Cift -> erkek/kadin, Bridesmaids -> gelin/nedime, Grup/Crew -> Kisi 1-6. */
export function personSetsFor(categories: readonly string[]): PersonSet[] {
  const out = new Set<PersonSet>();
  for (const raw of categories) {
    const c = raw.toLocaleLowerCase("tr");
    if (/aile|family|anne|baba|mom|dad|mother|father|çocuk|kids/.test(c)) out.add("family");
    if (/çift|cift|couple|sevgili|karı|koca|husband|wife/.test(c)) out.add("couple");
    if (/bride|gelin|nedime|bachelorette|wedding|düğün/.test(c)) out.add("bridal");
    if (/grup|group|crew|team|ekip|arkadaş|friends|squad|takım/.test(c)) out.add("group");
  }
  return [...out];
}

/** Kutularda secilebilecek kisiler (sirali, tekrarsiz). */
export function personsFor(categories: readonly string[]): Person[] {
  const set = new Set(personSetsFor(categories).flatMap((k) => PERSON_SETS[k] as readonly Person[]));
  return PERSONS.filter((p) => set.has(p));
}
