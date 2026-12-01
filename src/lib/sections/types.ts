// Bolum/SKU DTO ve girdi semalari (istemci ve sunucuda kullanilabilir).
import { z } from "zod";
import { validateSectionTitle } from "@/lib/etsy/limits";
import { refineWith } from "@/lib/etsy/zod";
import { SECTION_CODE_RE } from "./code";
import type { InkTone } from "@/lib/profiles/types";

import { DESIGN_ROLES, DESIGN_ROLE_LABELS, type DesignRole } from "@/lib/design-roles";

export const FILE_ROLES = DESIGN_ROLES;
export type FileRole = DesignRole;
export const FILE_ROLE_LABELS: Record<FileRole, string> = DESIGN_ROLE_LABELS;

export const sectionNameSchema = z.string().trim().superRefine(refineWith(validateSectionTitle));

export const sectionCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(SECTION_CODE_RE, "Kod 2-6 karakter olmalı (A-Z, 0-9)");

export type SectionListItem = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  skuCount: number;
  /** Sıradaki SKU kodu, ör. "HAL-0004" (silinmiş SKU boşlukları önce doldurulur) */
  nextSkuCode: string;
  /** Sıradaki (ilk boş) SKU numarası */
  nextSkuNumber: number;
  /** Sıradaki boş numaralar, sırasıyla (yükleme ekranındaki tahmini kodlar için) */
  freeSkuNumbers: number[];
  etsySectionId: string | null;
  /** app | imported: magazadan gelen bolum Etsy'de degistirilemez/silinemez (yeniden adlandirma/silme yalnizca yerel) */
  origin: "app" | "imported";
  driveFolderId: string | null;
  /** Etiket kutuphanesi (en fazla 13); yeni taslak ilanlara profil etiketlerinden once eklenir */
  tags: string[];
};

export type SkuDesignDTO = {
  id: string;
  number: number;
  inkTone: InkTone;
  /** Cok kisili mockup icin kisi (dad, mom, bride, p1...); bos = herkes */
  person: string;
  originalName: string | null;
  /** Ön dosya başta olacak şekilde sıralı */
  files: { id: string; role: FileRole; fileName: string; status: string }[];
};

export type SkuCardDTO = {
  id: string;
  code: string;
  /** Her zaman SKU koduyla aynı */
  displayName: string;
  /** Türev özet: tüm tasarımlar aynı tonda ise o ton, karışıksa "any" */
  inkTone: InkTone;
  status: "draft" | "ready";
  designCount: number;
  designs: SkuDesignDTO[];
  /** Bu SKU'nun hangi profillerle ilana dönüştürüldüğü */
  listedWith: { profileName: string; count: number }[];
  listedProfileIds: string[];
};

export type ReservedSku = {
  id: string;
  sectionId: string;
  number: number;
  code: string;
  displayName: string;
};
