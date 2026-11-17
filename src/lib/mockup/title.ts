// Taslak ilan basligi: "<tasarim adi> <baslik eki>", Etsy siniri 140 karakter. Client ve server tarafinda kullanilir.
import { truncateAtWord } from "@/lib/profiles/build-listing";

export function buildListingTitle(designName: string, titleSuffix: string): string {
  return truncateAtWord(`${designName.trim()} ${titleSuffix.trim()}`.trim(), 140);
}
