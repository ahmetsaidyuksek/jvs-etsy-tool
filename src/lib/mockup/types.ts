// Mockup (taslak olusturma) girdi semasi ve sonuc tipleri. Client ve server tarafinda kullanilir.
import { z } from "zod";

export const MAX_DESIGNS_PER_CALL = 100;
export const MAX_PROFILES_PER_CALL = 10;
export const MAX_COMBINATIONS_PER_CALL = 500;

const idSchema = z.string().trim().min(1).max(64);

function unique(values: string[]): boolean {
  return new Set(values).size === values.length;
}

export const createDraftsSchema = z
  .object({
    designIds: z
      .array(idSchema)
      .min(1, "En az bir tasarım seçin")
      .max(MAX_DESIGNS_PER_CALL, `En fazla ${MAX_DESIGNS_PER_CALL} tasarım seçilebilir`)
      .refine(unique, "Tasarım seçimi tekrar içeriyor"),
    profileIds: z
      .array(idSchema)
      .min(1, "En az bir profil seçin")
      .max(MAX_PROFILES_PER_CALL, `En fazla ${MAX_PROFILES_PER_CALL} profil seçilebilir`)
      .refine(unique, "Profil seçimi tekrar içeriyor"),
  })
  .refine((v) => v.designIds.length * v.profileIds.length <= MAX_COMBINATIONS_PER_CALL, {
    message: `Bir seferde en fazla ${MAX_COMBINATIONS_PER_CALL} kombinasyon oluşturulabilir`,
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
