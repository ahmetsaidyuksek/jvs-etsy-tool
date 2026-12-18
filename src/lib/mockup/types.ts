// Mockup (taslak olusturma) girdi semasi ve sonuc tipleri. Client ve server tarafinda kullanilir.
import { z } from "zod";

export const MAX_SKUS_PER_CALL = 100;
export const MAX_PROFILES_PER_CALL = 10;
export const MAX_COMBINATIONS_PER_CALL = 500;

const idSchema = z.string().trim().min(1).max(64);

function unique(values: string[]): boolean {
  return new Set(values).size === values.length;
}

export const createDraftsSchema = z
  .object({
    skuIds: z
      .array(idSchema)
      .min(1, "Select at least one design (SKU)")
      .max(MAX_SKUS_PER_CALL, `Select up to ${MAX_SKUS_PER_CALL} designs`)
      .refine(unique, "Duplicate design selected"),
    profileIds: z
      .array(idSchema)
      .min(1, "Select at least one profile")
      .max(MAX_PROFILES_PER_CALL, `Select up to ${MAX_PROFILES_PER_CALL} profiles`)
      .refine(unique, "Duplicate profile selected"),
  })
  .refine((v) => v.skuIds.length * v.profileIds.length <= MAX_COMBINATIONS_PER_CALL, {
    message: `Create up to ${MAX_COMBINATIONS_PER_CALL} combinations at once`,
    path: ["profileIds"],
  });

export type CreateDraftsInput = z.input<typeof createDraftsSchema>;

export type SkippedCombination = {
  designName: string;
  profileName: string;
  reason: string;
};

export type CreateDraftsOutcome = {
  created: number;
  skippedExisting: number;
  skippedNoColors: SkippedCombination[];
  /** Olusturulamayan kombinasyonlar (beklenmeyen dogrulama hatalari) */
  failed: SkippedCombination[];
  ids: string[];
};

export type CreateDraftsResult = ({ ok: true } & CreateDraftsOutcome) | { ok: false; error: string };
