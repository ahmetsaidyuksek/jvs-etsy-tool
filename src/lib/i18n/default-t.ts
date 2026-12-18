import { en } from "./dictionaries/en";
import { createT, type TFunction } from "./translate";

export type { TFunction };
export const DEFAULT_T: TFunction = createT(en);
