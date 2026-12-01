import "server-only";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { cleanSelection } from "@/lib/profile-media/options";
import { alreadyLinked, readPicked, tidy, type ImportResult } from "@/lib/profile-media/import";
import { classifyPicked } from "@/lib/profile-media/import-plan";
import { MAX_VIEW_LENGTH, mockupFileName, uniqueFileName, viewLabelOf } from "@/lib/profile-media/types";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { ensureLibraryFolder } from "./service";
import { MAX_LIBRARY_MOCKUPS, asMockupAge, type LibraryImportFile } from "./types";
import { asAngle } from "@/lib/mockups/placements";

/** Picker ile secilen gorselleri kutuphaneye bos mockup olarak ekler (dosya yeniden adlandirilir; istenirse Blank Mockups klasorune TASINIR). */
export async function importLibraryMockups(input: { files: LibraryImportFile[]; moveIntoFolder: boolean }): Promise<ImportResult> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
  const existing = await prisma.libraryMockup.findMany({ select: { fileName: true, rank: true, colorId: true } });
  if (existing.length + input.files.length > MAX_LIBRARY_MOCKUPS) throw new UploadError(`Kütüphanede en fazla ${MAX_LIBRARY_MOCKUPS} boş mockup olabilir.`);
  const colors = new Map((await prisma.mockupColor.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]));

  const out: ImportResult = { added: 0, warnings: [], errors: [] };
  const names = existing.map((e) => e.fileName);
  const ranks = new Map<string, number>();
  for (const e of existing) ranks.set(e.colorId, Math.max(ranks.get(e.colorId) ?? 0, e.rank));

  for (const f of input.files) {
    try {
      const colorName = colors.get(f.colorId);
      if (!colorName) throw new UploadError("Renk bulunamadı; kütüphane renk listesinden seçin.");
      const sel = { genders: cleanSelection(f.genders ?? []), placements: cleanSelection(f.placements ?? []), views: cleanSelection(f.views ?? []) };
      if (Object.values(sel).some((l) => l.length > 10 || l.some((x) => x.length > MAX_VIEW_LENGTH))) throw new UploadError("Seçimler en fazla 10 değer ve 40 karakter olabilir.");
      const note = (f.viewNote ?? "").trim();
      const garmentType = (f.garmentType ?? "").trim();
      if (note.length > MAX_VIEW_LENGTH || garmentType.length > MAX_VIEW_LENGTH) throw new UploadError(`Açıklama ve tişört türü en fazla ${MAX_VIEW_LENGTH} karakter olmalı.`);
      const meta = await readPicked(f.driveFileId);
      const cls = classifyPicked(meta.mimeType, meta.size ? Number(meta.size) : undefined);
      if (cls.kind !== "photo" && cls.kind !== "image") throw new UploadError(cls.reason ?? `"${meta.name}" görsel değil.`);
      if (await alreadyLinked(meta.id)) throw new UploadError(`"${meta.name}" zaten bir kayda bağlı.`);
      const fileName = uniqueFileName(mockupFileName({ colorValue: colorName, garmentType, ...sel, viewNote: note }, meta.mimeType), names);
      const rank = (ranks.get(f.colorId) ?? 0) + 1;
      await prisma.libraryMockup.create({
        data: {
          colorId: f.colorId,
          garmentType,
          modelIds: JSON.stringify(f.modelIds ?? []),
          viewLabel: viewLabelOf(sel.views),
          genders: JSON.stringify(sel.genders),
          placements: JSON.stringify(sel.placements),
          views: JSON.stringify(sel.views),
          viewNote: note,
          ageGroup: asMockupAge(f.ageGroup),
          angle: asAngle(f.angle),
          categories: JSON.stringify(cleanSelection(f.categories ?? []).slice(0, 10)),
          themes: JSON.stringify(cleanSelection(f.themes ?? []).slice(0, 10)),
          rank,
          fileName,
          originalName: meta.name.slice(0, 255),
          mimeType: meta.mimeType,
          sizeBytes: Number(meta.size ?? 0) || 1,
          width: meta.imageMediaMetadata?.width ?? null,
          height: meta.imageMediaMetadata?.height ?? null,
          driveFileId: meta.id,
          status: "uploaded",
        },
      });
      names.push(fileName);
      ranks.set(f.colorId, rank);
      out.added++;
      // <kok>/<ana tur>/Blank Mockups (ana tur: dosyanin modelinden)
      const folderId = input.moveIntoFolder ? await ensureLibraryFolder(f.modelIds ?? []) : null;
      await tidy(meta, fileName, folderId, out.warnings);
    } catch (err) {
      out.errors.push(message(err, "Dosya eklenemedi."));
    }
  }
  return out;
}
