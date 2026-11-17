// Bolum/SKU DTO ve girdi semalari (istemci ve sunucuda kullanilabilir).
import { z } from "zod";
import { SECTION_CODE_RE, SECTION_NAME_MAX } from "./code";
import type { InkTone } from "@/lib/profiles/types";

export const FILE_ROLES = ["front", "back", "sleeve"] as const;
export type FileRole = (typeof FILE_ROLES)[number];
export const FILE_ROLE_LABELS: Record<FileRole, string> = { front: "Ön", back: "Arka", sleeve: "Kol" };

export const sectionNameSchema = z
  .string()
  .trim()
  .min(1, "Bölüm adı boş olamaz")
  .max(SECTION_NAME_MAX, `Bölüm adı en fazla ${SECTION_NAME_MAX} karakter olabilir (Etsy sınırı)`);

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
  /** Sıradaki SKU kodu, ör. "HAL-0004" */
  nextSkuCode: string;
  nextSkuNumber: number;
  etsySectionId: string | null;
  driveFolderId: string | null;
};

export type SkuDesignDTO = {
  id: string;
  number: number;
  inkTone: InkTone;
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
