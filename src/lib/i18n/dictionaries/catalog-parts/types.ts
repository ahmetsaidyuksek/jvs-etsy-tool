import type { catalogPartsTr } from "./tr";

/** `as const` sabit dizgeleri `string`e genisletir; en/de ayni sekle uymak zorunda. */
export type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type CatalogParts = Widen<typeof catalogPartsTr>;
