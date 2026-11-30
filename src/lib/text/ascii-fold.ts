// Saf metin yardimcisi (istemci + sunucu): node:crypto gibi bagimliligi YOK; istemci paketine guvenle girer.
const TR_MAP: Record<string, string> = {
  ç: "c",
  Ç: "C",
  ğ: "g",
  Ğ: "G",
  ı: "i",
  İ: "I",
  ö: "o",
  Ö: "O",
  ş: "s",
  Ş: "S",
  ü: "u",
  Ü: "U",
};

/** Turkce harfleri ASCII karsiliklarina cevirir ve aksanlari kaldirir. */
export function asciiFold(text: string): string {
  let out = "";
  for (const ch of text) out += TR_MAP[ch] ?? ch;
  return out.normalize("NFD").replace(/[̀-ͯ]/g, "");
}
