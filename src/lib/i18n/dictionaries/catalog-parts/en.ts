import { sectionsEn } from "./sections";
import { mockuplibEn } from "./mockuplib";
import { profileEn } from "./profile";
import { sharedEn } from "./shared";
import type { CatalogParts } from "./types";

export const catalogPartsEn: CatalogParts = {
  ...sectionsEn,
  ...mockuplibEn,
  ...profileEn,
  ...sharedEn,
};
