// Katalog alani (bolumler, bos mockuplar, profil alt bilesenleri, ortak diyaloglar) metinleri (Turkce kaynak). tr.ts icine yayilir.
import { sectionsTr } from "./sections";
import { mockuplibTr } from "./mockuplib";
import { profileTr } from "./profile";
import { sharedTr } from "./shared";

export const catalogPartsTr = {
  ...sectionsTr,
  ...mockuplibTr,
  ...profileTr,
  ...sharedTr,
} as const;
