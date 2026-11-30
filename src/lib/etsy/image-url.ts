// Etsy CDN gorsel boyutlari (saf): ayni dosyanin kucuk surumu URL'deki "il_<boyut>." parcasi degistirilerek alinir.
// Kayitlarda tam boy (il_fullxfull, 1-3 MB) tutulur; listelerde ve onizlemelerde kucuk surum kullanilir.
export type EtsyImageSize = "75x75" | "170x135" | "340x270" | "570xN" | "794xN" | "fullxfull";

const SIZE_PART = /\/il_(?:fullxfull|\d+x\d+|\d+xN)\./;

/** Etsy CDN adresini istenen boyuta cevirir; Etsy adresi degilse aynen dondurur. */
export function etsyImageSize(url: string, size: EtsyImageSize): string {
  if (!/^https:\/\/i\.etsystatic\.com\//.test(url)) return url;
  return SIZE_PART.test(url) ? url.replace(SIZE_PART, `/il_${size}.`) : url;
}
