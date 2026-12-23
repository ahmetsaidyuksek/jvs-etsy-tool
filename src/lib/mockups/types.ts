// Mockup uretimi: istemci ile sunucu arasindaki DTO'lar ve dogrulama semalari ("server-only" yok).
import { z } from "zod";
import { MAX_LISTING_IMAGES, driveIdSchema } from "../profile-media/types";
import { MAX_RENDERS_PER_PAIR, type PlanColor, type PlanDesign, type PlanMockup } from "./plan";

const id64 = z.string().trim().min(1).max(64);

export type ActionResult<T = undefined> = ({ ok: true } & (T extends undefined ? object : { data: T })) | { ok: false; error: string; resetRun?: boolean };

/** Bir SKU x profil icin tarayicida cizim yapmaya yetecek her sey (yalnizca bu kayitlara ait Drive kimlikleri). */
import type { MockupBadges } from "./badges";

export type RenderPlanDTO = {
  sku: { id: string; code: string; sectionName: string };
  profile: { id: string; name: string; fixedPhotosPosition: "before" | "after"; colors: PlanColor[] };
  designs: PlanDesign[];
  /** Yalnizca yuklenmis (Drive'da) bos mockup'lar; Tisort turu profil bedenleriyle uyusmayanlar zaten elenmistir */
  mockups: PlanMockup[];
  /** Tisort turu <-> beden kuraliyla atlanan mockup'lar icin notlar ("Long Sleeve mockup'ı bu profilde ... atlandı.") */
  garmentNotes: string[];
  /** Yuklenmis sabit fotograflar (sirali) */
  /** Profil sabit fotograflari + profilin katalog modelinin sabit gorselleri (driveFileId dolu = model gorseli) */
  fixedPhotos: { id: string; fileName: string; driveFileId?: string }[];
  video: { id: string; fileName: string } | null;
  /** Bu SKU x profil icin daha once uretilmis, cope atilmamis dosya sayisi */
  previousCount: number;
  listing: { id: string; imageCount: number } | null;
  /** Mockup etiketleri (renk adi, sabit yazilar) */
  badges: MockupBadges;
};

export const renderPlanSchema = z.object({ skuId: id64, profileId: id64 });
export type RenderPlanInput = z.input<typeof renderPlanSchema>;

export const MAX_GENERATED_BYTES = 40 * 1024 * 1024;

export const prepareRunSchema = z.object({
  skuId: id64,
  profileId: id64,
  origin: z.string().min(1).max(300),
  runId: z.uuid().optional(),
  /** Onceki uretimlerin dosya adlari (cope tasinacaksa) yeni adlari etkilemez */
  trashPrevious: z.boolean(),
  /** Ilana secilenler (sirasiyla), ardindan "yalnizca Drive'a kaydet" secilenler */
  items: z
    .array(
      z.object({
        designId: id64,
        blankMockupId: id64,
        size: z.number().int().min(1, "Cannot upload an empty image").max(MAX_GENERATED_BYTES, "Image too large"),
        selected: z.boolean(),
      }),
    )
    .min(1, "Select at least one image")
    .max(MAX_RENDERS_PER_PAIR),
});
export type PrepareRunInput = z.input<typeof prepareRunSchema>;

export type PreparedRunFile = { rowId: string; designId: string; blankMockupId: string; fileName: string; uploadUrl: string; selected: boolean };
export type PrepareRunResult = { runId: string; folderPath: string; files: PreparedRunFile[]; completedCount: number };

export const completeFileSchema = z.object({ rowId: id64, driveFileId: driveIdSchema });
export const failFileSchema = z.object({ rowId: id64 });

export const finalizeRunSchema = z.object({ runId: id64, trashPrevious: z.boolean() });
export type FinalizeRunResult = {
  listingId: string;
  listingCreated: boolean;
  imageCount: number;
  hasVideo: boolean;
  trashed: number;
  warnings: string[];
};

export const DRIVE_READ_URL = "https://www.googleapis.com/drive/v3/files";
export { MAX_LISTING_IMAGES };
