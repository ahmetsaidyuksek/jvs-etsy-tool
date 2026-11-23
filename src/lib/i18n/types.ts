import type { tr } from "./dictionaries/tr";

/** `as const` sabit dizgeleri `string`e genisletir; en/de ayni sekle uymak zorunda. */
type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type Dictionary = Widen<typeof tr>;

type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
export type TranslationKey = Paths<Dictionary>;
