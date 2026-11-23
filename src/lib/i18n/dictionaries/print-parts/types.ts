import type { printPartsTr } from "./tr";

/** `as const` sabit dizgeleri `string`e genisletir; en/de ayni sekle uymak zorunda. */
type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type PrintParts = Widen<typeof printPartsTr>;
