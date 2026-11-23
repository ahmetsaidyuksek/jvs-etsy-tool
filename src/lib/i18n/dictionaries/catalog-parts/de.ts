import { sectionsDe } from "./sections";
import { mockuplibDe } from "./mockuplib";
import { profileDe } from "./profile";
import { sharedDe } from "./shared";
import type { CatalogParts } from "./types";

export const catalogPartsDe: CatalogParts = {
  ...sectionsDe,
  ...mockuplibDe,
  ...profileDe,
  ...sharedDe,
};
