// Sunucu/istemci ortak yardimcilar icin varsayilan (Turkce) ceviri fonksiyonu: `t` verilmeyen cagrilar eski Turkce metni dondurur.
import { tr } from "./dictionaries/tr";
import { createT, type TFunction } from "./translate";

export type { TFunction };
export const DEFAULT_T: TFunction = createT(tr as never);
