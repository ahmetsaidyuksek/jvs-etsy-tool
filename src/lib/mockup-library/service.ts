import "server-only";
import { parseIdList } from "@/lib/brand-catalog/multi-profile";
import { audienceList, toAgeGroup, toGenders } from "@/lib/brand-catalog/types";
import { asAngle, placesForModel, toPlacementRoles } from "@/lib/mockups/placements";
import { HEX_RE, guessColorHex } from "@/lib/colors/guess";
import { categoryIdOfModels, ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { prisma } from "@/lib/db";
import {
  DriveError,
  createResumableUpload,
  getConnectionInfo,
  getUploadedFile,
  renameFile,
} from "@/lib/drive";
import { copyBoxesForTarget, validBoxCopyTargets } from "@/lib/copy/plan";
import { parsePrintAreas, sanitizePrintAreas, type PrintArea } from "@/lib/mockups/geometry";
import { cleanSelection, parseStoredList } from "@/lib/profile-media/options";
import { IMAGE_MIME_TYPES, MAX_VIEW_LENGTH, mockupFieldsOf, mockupFileName, uniqueFileName, viewLabelOf, type BlankMockupDTO, type MediaStatus } from "@/lib/profile-media/types";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { resolveLinkedMockups } from "./links";
import { overrideFor, planAutoMatch, primaryClearIds, reorderWithinGroup, sortLinks, type AutoMatchItem, type ProfileLinkDTO } from "./matching";
import {
  MAX_LIBRARY_MOCKUPS,
  MAX_MOCKUP_COLORS,
  asColorSort,
  asMockupAge,
  asShade,
  colorKey,
  colorNameError,
  effectiveColorValue,
  prepareLibraryMockupSchema,
  type CatalogModelOption, type LibraryMockupDTO,
  type LibraryState,
  type MockupColorDTO,
  type PrepareLibraryMockupInput,
  type Shade,
  sortColors,
  type ColorSort,
  type ColorProfileOption,
} from "./types";
import { getSetting, setSetting } from "@/lib/settings";
import { colorVariationIndex, parseVariationModel, shadeOf } from "@/lib/variations/model";

export { UploadError };

const withRelations = { color: true, links: { select: { profile: { select: { id: true, name: true } } } } } as const;
type Row = NonNullable<Awaited<ReturnType<typeof prisma.libraryMockup.findFirst<{ include: typeof withRelations }>>>>;

async function assertConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
}

// --- DTO / durum -----------------------------------------------------------------------

function mockupDTO(r: Row): LibraryMockupDTO {
  const f = mockupFieldsOf(r);
  return {
    id: r.id,
    colorId: r.colorId,
    colorName: r.color.name,
    shade: asShade(r.color.shade),
    garmentType: r.garmentType,
    modelIds: parseIdList(r.modelIds),
    ageGroup: r.ageGroup,
    angle: r.angle,
    categories: parseStoredList(r.categories),
    themes: parseStoredList(r.themes),
    genders: [...f.genders],
    placements: [...f.placements],
    views: [...f.views],
    viewNote: r.viewNote,
    fileName: r.fileName,
    originalName: r.originalName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    width: r.width,
    height: r.height,
    status: r.status as MediaStatus,
    driveMissing: r.status === "failed" && Boolean(r.driveFileId),
    printAreas: parsePrintAreas(r.printAreas),
    linkedProfiles: r.links.map((l) => l.profile).sort((a, b) => a.name.localeCompare(b.name, "tr")),
  };
}

/** Tum kutuphane: renkler (sirali, kullanan mockup sayisiyla) ve mockup'lar (renk sirasi, olusturma sirasi). */
export async function getLibraryState(): Promise<LibraryState> {
  const [colors, rows, connection, colorSort] = await Promise.all([
    prisma.mockupColor.findMany({ orderBy: [{ rank: "asc" }, { name: "asc" }], include: { _count: { select: { mockups: true } } } }),
    prisma.libraryMockup.findMany({ include: withRelations, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    getConnectionInfo(),
    getColorSort(),
  ]);
  const colorRank = new Map(colors.map((c) => [c.id, c.rank]));
  const mockups = rows.map(mockupDTO).sort((a, b) => (colorRank.get(a.colorId) ?? 0) - (colorRank.get(b.colorId) ?? 0));
  const colorDTOs: MockupColorDTO[] = colors.map((c) => ({ id: c.id, name: c.name, shade: asShade(c.shade), hex: c.hex ?? guessColorHex(c.name), rank: c.rank, mockupCount: c._count.mockups }));
  return { colors: colorDTOs, mockups, connected: connection !== null, colorSort };
}

// --- Drive klasoru ---------------------------------------------------------------------------

/** `JVS - Listing Tool/<ana tur>/Blank Mockups` klasorunu bulur/olusturur (ana tur: mockup'in modelinden). */
export async function ensureLibraryFolder(modelIds: readonly string[] = []): Promise<string> {
  try {
    return await ensureFeatureFolder("mockupLibrary", await categoryIdOfModels(modelIds));
  } catch (err) {
    throw new UploadError(message(err, "Blank Mockups klasörü hazırlanamadı."));
  }
}

// --- Renkler ---------------------------------------------------------------------------------

async function colorNameTaken(name: string, exceptId?: string): Promise<boolean> {
  const key = colorKey(name);
  const all = await prisma.mockupColor.findMany({ select: { id: true, name: true } });
  return all.some((c) => c.id !== exceptId && colorKey(c.name) === key);
}

const cleanHex = (v: string | null | undefined): string | null => (v && HEX_RE.test(v.trim()) ? v.trim().toUpperCase() : null);

export async function createColor(rawName: string, shade: Shade, hex?: string | null): Promise<LibraryState> {
  const name = rawName.trim().replace(/\s+/g, " ");
  const err = colorNameError(name);
  if (err) throw new UploadError(err);
  if (await colorNameTaken(name)) throw new UploadError(`"${name}" adlı bir renk zaten var.`);
  if ((await prisma.mockupColor.count()) >= MAX_MOCKUP_COLORS) throw new UploadError(`En fazla ${MAX_MOCKUP_COLORS} renk olabilir.`);
  const last = await prisma.mockupColor.aggregate({ _max: { rank: true } });
  await prisma.mockupColor.create({ data: { name, shade, hex: cleanHex(hex) ?? guessColorHex(name), rank: (last._max.rank ?? 0) + 1 } });
  await applyColorSort();
  return getLibraryState();
}

/** Toplu renk ekleme: var olan adlar atlanir; sinir (en fazla renk) asilirsa kalanlar eklenmez. */
export async function createColorsBulk(text: string): Promise<{ state: LibraryState; added: string[]; existing: string[]; invalid: string[]; overLimit: string[] }> {
  const { parseColorLines } = await import("./bulk-colors");
  const parsed = parseColorLines(text);
  const all = await prisma.mockupColor.findMany({ select: { name: true } });
  const taken = new Set(all.map((c) => colorKey(c.name)));
  const added: string[] = [];
  const existing: string[] = [...parsed.duplicates];
  const overLimit: string[] = [];
  let count = all.length;
  let rank = (await prisma.mockupColor.aggregate({ _max: { rank: true } }))._max.rank ?? 0;
  for (const r of parsed.rows) {
    if (taken.has(colorKey(r.name))) {
      existing.push(r.name);
      continue;
    }
    if (count >= MAX_MOCKUP_COLORS) {
      overLimit.push(r.name);
      continue;
    }
    rank += 1;
    await prisma.mockupColor.create({ data: { name: r.name, shade: r.shade, hex: cleanHex(r.hex) ?? guessColorHex(r.name), rank } });
    taken.add(colorKey(r.name));
    added.push(r.name);
    count += 1;
  }
  if (added.length) await applyColorSort();
  return { state: await getLibraryState(), added, existing, invalid: parsed.invalid, overLimit };
}

/**
 * Rengi gunceller. Ad degisirse: (1) rengi kullanan mockup'larin dosya adlari yeni ada gore yenilenir (Drive'da en iyi caba),
 * (2) adla eslesen profil baglantilari (colorValue bos) eski adi KALICI olarak tasir; boylece profillerin renk eslesmesi bozulmaz.
 */
export async function updateColor(id: string, patch: { name?: string; shade?: Shade; hex?: string | null }): Promise<LibraryState> {
  const color = await prisma.mockupColor.findUnique({ where: { id } });
  if (!color) throw new UploadError("Renk bulunamadı.");
  const data: { name?: string; shade?: Shade; hex?: string | null } = {};
  if (patch.shade && patch.shade !== asShade(color.shade)) data.shade = patch.shade;
  // hex: gecerli kod = elle secilen; null = otomatige don (addan tahmin)
  if (patch.hex !== undefined) {
    const next = patch.hex === null ? null : cleanHex(patch.hex);
    if (patch.hex !== null && !next) throw new UploadError("Geçersiz renk kodu.");
    if (next !== color.hex) data.hex = next;
  }
  const newName = patch.name === undefined ? undefined : patch.name.trim().replace(/\s+/g, " ");
  if (newName !== undefined && newName !== color.name) {
    const err = colorNameError(newName);
    if (err) throw new UploadError(err);
    if (await colorNameTaken(newName, id)) throw new UploadError(`"${newName}" adlı bir renk zaten var.`);
    data.name = newName;
  }
  if (Object.keys(data).length === 0) return getLibraryState();

  const renames: { driveFileId: string; to: string }[] = [];
  await prisma.$transaction(async (tx) => {
    await tx.mockupColor.update({ where: { id }, data });
    if (data.name === undefined) return;
    const mockups = await tx.libraryMockup.findMany({ where: { colorId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    const ids = mockups.map((m) => m.id);
    if (ids.length > 0) await tx.profileMockupLink.updateMany({ where: { libraryMockupId: { in: ids }, colorValue: null }, data: { colorValue: color.name } });
    const others = await tx.libraryMockup.findMany({ where: { colorId: { not: id } }, select: { fileName: true } });
    const taken = others.map((o) => o.fileName);
    for (const m of mockups) {
      const f = mockupFieldsOf(m);
      const to = uniqueFileName(mockupFileName({ colorValue: data.name, garmentType: m.garmentType, ...f }, m.mimeType), taken);
      taken.push(to);
      if (to !== m.fileName) {
        await tx.libraryMockup.update({ where: { id: m.id }, data: { fileName: to } });
        if (m.driveFileId) renames.push({ driveFileId: m.driveFileId, to });
      }
    }
  });
  await renameInDrive(renames);
  await applyColorSort();
  return getLibraryState();
}

/** Drive adlarini en iyi caba ile gunceller (bagli degilse/hata olursa sessizce atlanir; "Drive'i kontrol et" senkronu duzeltir). */
async function renameInDrive(items: { driveFileId: string; to: string }[]): Promise<void> {
  if (items.length === 0 || !(await getConnectionInfo())) return;
  for (const it of items) {
    try {
      await renameFile(it.driveFileId, it.to);
    } catch {
      // ad sonradan senkronla duzeltilir
    }
  }
}

/** Yalnizca kullanilmayan renk silinir. */
export async function deleteColor(id: string): Promise<LibraryState> {
  const color = await prisma.mockupColor.findUnique({ where: { id }, include: { _count: { select: { mockups: true } } } });
  if (!color) throw new UploadError("Renk bulunamadı.");
  if (color._count.mockups > 0) throw new UploadError(`"${color.name}" rengini ${color._count.mockups} boş mockup kullanıyor; silinemez.`);
  await prisma.mockupColor.delete({ where: { id } });
  return getLibraryState();
}

export async function moveColor(id: string, dir: "up" | "down"): Promise<LibraryState> {
  const all = await prisma.mockupColor.findMany({ orderBy: [{ rank: "asc" }, { name: "asc" }], select: { id: true, rank: true } });
  const ids = all.map((c) => c.id);
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return getLibraryState();
  [ids[i], ids[j]] = [ids[j], ids[i]];
  // Yalnizca sirasi degisenler, 25'lik parcalarla (uzak veritabaninda islem zaman asimi olmasin)
  const old = new Map(all.map((c) => [c.id, c.rank]));
  const changed = ids.map((cid, k) => ({ cid, rank: k + 1 })).filter((x) => old.get(x.cid) !== x.rank);
  for (let s = 0; s < changed.length; s += 25) {
    await prisma.$transaction(changed.slice(s, s + 25).map((x) => prisma.mockupColor.update({ where: { id: x.cid }, data: { rank: x.rank } })));
  }
  // Elle tasima otomatik siralamayi kapatir (o anki sira korunur).
  await setSetting(COLOR_SORT_KEY, "manual");
  return getLibraryState();
}

// --- Renk siralamasi ---------------------------------------------------------------------------

const COLOR_SORT_KEY = "mockup_color_sort";

export async function getColorSort(): Promise<ColorSort> {
  return asColorSort(await getSetting(COLOR_SORT_KEY));
}

/** Otomatik kipte rank'lari kipe gore yeniden yazar (rank her yerde renk sirasi olarak kullanilir). Elle kipte dokunmaz. */
async function applyColorSort(mode?: ColorSort): Promise<void> {
  const m = mode ?? (await getColorSort());
  if (m === "manual") return;
  const all = await prisma.mockupColor.findMany({ select: { id: true, name: true, shade: true, rank: true } });
  const sorted = sortColors(all.map((c) => ({ ...c, shade: asShade(c.shade) })), m);
  const changed = sorted.map((c, k) => ({ id: c.id, rank: k + 1, old: c.rank })).filter((x) => x.rank !== x.old);
  // Uzak veritabaninda (Turso) yuzlerce guncelleme tek islemde 5 sn sinirini asar: 25'lik parcalar.
  for (let i = 0; i < changed.length; i += 25) {
    await prisma.$transaction(changed.slice(i, i + 25).map((x) => prisma.mockupColor.update({ where: { id: x.id }, data: { rank: x.rank } })));
  }
}

export async function setColorSort(mode: ColorSort): Promise<LibraryState> {
  await setSetting(COLOR_SORT_KEY, mode);
  await applyColorSort(mode);
  return getLibraryState();
}

/** Marka katalogundan renk ekler (ad + ton); adi zaten olanlar atlanir (mevcut ton korunur). Siralama kipi uygulanir. */
export async function addCatalogColors(items: readonly { name: string; shade: Shade }[]): Promise<{ added: string[]; skipped: string[] }> {
  const existing = await prisma.mockupColor.findMany({ select: { name: true, rank: true } });
  const taken = new Set(existing.map((c) => colorKey(c.name)));
  let rank = Math.max(0, ...existing.map((c) => c.rank));
  const added: string[] = [];
  const skipped: string[] = [];
  for (const it of items) {
    const name = it.name.trim().replace(/\s+/g, " ");
    if (!name || colorNameError(name) || taken.has(colorKey(name)) || existing.length + added.length >= MAX_MOCKUP_COLORS) {
      skipped.push(it.name);
      continue;
    }
    await prisma.mockupColor.create({ data: { name, shade: it.shade, hex: guessColorHex(name), rank: ++rank } });
    taken.add(colorKey(name));
    added.push(name);
  }
  if (added.length > 0) await applyColorSort();
  return { added, skipped };
}

export type { ColorProfileOption };

/** Renk varyasyonu olan profiller ("Profilden renk al" secicisi icin). */
export async function listColorProfiles(): Promise<ColorProfileOption[]> {
  const rows = await prisma.listingProfile.findMany({ select: { id: true, name: true, variationsJson: true }, orderBy: { name: "asc" } });
  return rows.flatMap((r) => {
    const m = parseVariationModel(r.variationsJson);
    const idx = m ? colorVariationIndex(m.variations) : -1;
    return m && idx >= 0 ? [{ id: r.id, name: r.name, colorCount: m.variations[idx].values.length }] : [];
  });
}

/** Profilin renk varyasyonundaki renkleri (tonlariyla) kutuphaneye ekler; adi zaten olanlar atlanir. */
export async function importProfileColors(profileId: string): Promise<{ state: LibraryState; added: number; skipped: number }> {
  const profile = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { variationsJson: true } });
  if (!profile) throw new UploadError("Profil bulunamadı.");
  const model = parseVariationModel(profile.variationsJson);
  const idx = model ? colorVariationIndex(model.variations) : -1;
  if (!model || idx < 0) throw new UploadError("Bu profilde renk varyasyonu yok.");
  const existing = await prisma.mockupColor.findMany({ select: { name: true, rank: true } });
  const taken = new Set(existing.map((c) => colorKey(c.name)));
  let rank = Math.max(0, ...existing.map((c) => c.rank));
  let added = 0;
  let skipped = 0;
  for (const v of model.variations[idx].values) {
    const name = v.value.trim().replace(/\s+/g, " ");
    if (!name || colorNameError(name) || taken.has(colorKey(name)) || existing.length + added >= MAX_MOCKUP_COLORS) {
      skipped++;
      continue;
    }
    await prisma.mockupColor.create({ data: { name, shade: shadeOf(v), hex: guessColorHex(name), rank: ++rank } });
    taken.add(colorKey(name));
    added++;
  }
  await applyColorSort();
  return { state: await getLibraryState(), added, skipped };
}

// --- Yukleme ---------------------------------------------------------------------------------

/** Mockup formu: katalogdaki modeller ("Marka Kod – Ad"), Tur ve Kime ile. */
/** Tema secenekleri icin magaza bolum adlari. */
export async function listSectionNames(): Promise<string[]> {
  return (await prisma.section.findMany({ select: { name: true }, orderBy: { name: "asc" } })).map((s) => s.name);
}

export async function listCatalogModelOptions(): Promise<CatalogModelOption[]> {
  const rows = await prisma.catalogModel.findMany({ select: { id: true, code: true, name: true, kind: true, ageGroup: true, audience: true, printPlaces: true, mockupViews: true, brand: { select: { name: true } }, colors: { select: { colorId: true } } }, orderBy: [{ brand: { name: "asc" } }, { code: "asc" }, { name: "asc" }] });
  return rows.map((m) => ({ id: m.id, label: [m.brand.name, m.code, m.code && m.name ? "–" : "", m.name].filter(Boolean).join(" "), kind: m.kind, ageGroup: toAgeGroup(m.ageGroup), audience: toGenders(audienceList(m.audience)), colorIds: m.colors.map((c) => c.colorId), printPlaces: (() => { const ok = placesForModel(m.kind, m.name); const mine = toPlacementRoles(parseIdList(m.printPlaces)).filter((r) => ok.includes(r)); return mine.length ? mine : ok; })(), mockupViews: parseIdList(m.mockupViews) }));
}

/** Yalnizca var olan katalog modeli kimlikleri (tekrarsiz, sira korunur). */
async function existingModelIds(ids: readonly string[]): Promise<string[]> {
  const uniq = [...new Set(ids.filter(Boolean))].slice(0, 20);
  if (uniq.length === 0) return [];
  const found = new Set((await prisma.catalogModel.findMany({ where: { id: { in: uniq } }, select: { id: true } })).map((m) => m.id));
  return uniq.filter((id) => found.has(id));
}

export type PreparedLibraryMockup = { id: string; fileName: string; uploadUrl: string };

function cleanFields(v: { ageGroup?: string; angle?: string; categories?: string[]; themes?: string[]; genders?: string[]; placements?: string[]; views?: string[]; garmentType?: string; viewNote?: string; modelIds?: string[] }) {
  const sel = { genders: cleanSelection(v.genders ?? []), placements: cleanSelection(v.placements ?? []), views: cleanSelection(v.views ?? []) };
  return { ...sel, ageGroup: asMockupAge(v.ageGroup), angle: asAngle(v.angle), categories: cleanSelection(v.categories ?? []).slice(0, 10), themes: cleanSelection(v.themes ?? []).slice(0, 10), garmentType: (v.garmentType ?? "").trim(), viewNote: (v.viewNote ?? "").trim(), modelIds: [...new Set(v.modelIds ?? [])] };
}

/** Satir (pending) + Drive resumable oturumu; dosya baytlari sunucudan gecmez. */
export async function prepareLibraryMockup(raw: PrepareLibraryMockupInput, origin: string): Promise<PreparedLibraryMockup> {
  const parsed = prepareLibraryMockupSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError(parsed.error.issues[0]?.message ?? "Geçersiz dosya.");
  const v = parsed.data;
  await assertConnected();
  const color = await prisma.mockupColor.findUnique({ where: { id: v.colorId } });
  if (!color) throw new UploadError("Renk bulunamadı; kütüphane renk listesinden seçin.");
  const existing = await prisma.libraryMockup.findMany({ select: { fileName: true, rank: true, colorId: true } });
  if (existing.length >= MAX_LIBRARY_MOCKUPS) throw new UploadError(`Kütüphanede en fazla ${MAX_LIBRARY_MOCKUPS} boş mockup olabilir.`);
  const f = cleanFields(v);
  const fileName = uniqueFileName(mockupFileName({ colorValue: color.name, ...f }, v.mimeType), existing.map((e) => e.fileName));
  const modelIds = await existingModelIds(f.modelIds);
  const rank = Math.max(0, ...existing.filter((e) => e.colorId === color.id).map((e) => e.rank)) + 1;
  const folderId = await ensureLibraryFolder(modelIds);
  const row = await prisma.libraryMockup.create({
    data: {
      colorId: color.id,
      garmentType: f.garmentType,
      modelIds: JSON.stringify(modelIds),
      viewLabel: viewLabelOf(f.views),
      viewNote: f.viewNote,
      ageGroup: f.ageGroup,
      angle: f.angle,
      categories: JSON.stringify(f.categories),
      themes: JSON.stringify(f.themes),
      genders: JSON.stringify(f.genders),
      placements: JSON.stringify(f.placements),
      views: JSON.stringify(f.views),
      rank,
      fileName,
      originalName: v.name.slice(0, 255),
      mimeType: v.mimeType,
      sizeBytes: v.size,
      width: v.width ?? null,
      height: v.height ?? null,
      status: "pending",
    },
  });
  try {
    const { uploadUrl } = await createResumableUpload({ name: fileName, parentId: folderId, mimeType: v.mimeType, size: v.size, origin, allowedMimeTypes: IMAGE_MIME_TYPES });
    return { id: row.id, fileName, uploadUrl };
  } catch (err) {
    await prisma.libraryMockup.deleteMany({ where: { id: row.id } });
    throw new UploadError(message(err, "Yükleme oturumu açılamadı."));
  }
}

/** Yuklenen dosyayi Drive'dan dogrular (ust klasor + boyut) ve satiri "uploaded" yapar. */
export async function completeLibraryMockup(id: string, driveFileId: string): Promise<LibraryState> {
  await assertConnected();
  const row = await prisma.libraryMockup.findUnique({ where: { id } });
  if (!row) throw new UploadError("Dosya kaydı bulunamadı.");
  if (row.status === "uploaded" && row.driveFileId === driveFileId) return getLibraryState();
  const fail = async (msg: string): Promise<never> => {
    await prisma.libraryMockup.updateMany({ where: { id, status: { not: "uploaded" } }, data: { status: "failed" } });
    throw new UploadError(msg);
  };
  let folderId: string;
  try {
    folderId = await ensureLibraryFolder(parseIdList(row.modelIds));
  } catch (err) {
    return fail(message(err, "Kütüphane klasörü bulunamadı."));
  }
  let meta;
  try {
    meta = await getUploadedFile(driveFileId);
  } catch (err) {
    return fail(message(err, "Yüklenen dosya doğrulanamadı."));
  }
  if (!meta.parents?.includes(folderId)) return fail("Dosya beklenen klasörde değil.");
  if (Number(meta.size) !== row.sizeBytes) return fail("Dosya boyutu beklenenle eşleşmiyor; yükleme eksik olabilir.");
  try {
    await prisma.libraryMockup.update({ where: { id }, data: { status: "uploaded", driveFileId: meta.id } });
  } catch {
    return fail("Dosya kaydedilemedi (bu Drive dosyası başka bir kayda bağlı olabilir).");
  }
  return getLibraryState();
}

export async function failLibraryMockup(id: string): Promise<void> {
  await prisma.libraryMockup.updateMany({ where: { id, status: { not: "uploaded" } }, data: { status: "failed" } });
}

export async function retryLibraryMockup(id: string, origin: string): Promise<{ uploadUrl: string }> {
  await assertConnected();
  const row = await prisma.libraryMockup.findUnique({ where: { id } });
  if (!row) throw new UploadError("Dosya kaydı bulunamadı.");
  if (row.status === "uploaded") throw new UploadError("Bu dosya zaten yüklenmiş.");
  const folderId = await ensureLibraryFolder(parseIdList(row.modelIds));
  try {
    const { uploadUrl } = await createResumableUpload({ name: row.fileName, parentId: folderId, mimeType: row.mimeType, size: row.sizeBytes, origin, allowedMimeTypes: IMAGE_MIME_TYPES });
    await prisma.libraryMockup.update({ where: { id }, data: { status: "pending" } });
    return { uploadUrl };
  } catch (err) {
    throw new UploadError(message(err, "Yükleme oturumu açılamadı."));
  }
}

// --- Duzenleme -------------------------------------------------------------------------------

export type LibraryMockupPatch = {
  colorId?: string;
  garmentType?: string;
  modelIds?: string[];
  ageGroup?: string;
  angle?: string;
  categories?: string[];
  themes?: string[];
  genders?: string[];
  placements?: string[];
  views?: string[];
  viewNote?: string;
  printAreas?: PrintArea[];
};

/** Alanlari/baski kutularini gunceller. Ad bilesenleri degisirse dosya adi (kutuphanede benzersiz) ve Drive adi (en iyi caba) guncellenir. */
export async function updateLibraryMockup(id: string, patch: LibraryMockupPatch): Promise<LibraryState> {
  const row = await prisma.libraryMockup.findUnique({ where: { id }, include: { color: true } });
  if (!row) throw new UploadError("Mockup bulunamadı.");
  const data: { ageGroup?: string; angle?: string; categories?: string; themes?: string; colorId?: string; garmentType?: string; modelIds?: string; viewLabel?: string; genders?: string; placements?: string; views?: string; viewNote?: string; printAreas?: string; fileName?: string } = {};
  let colorName = row.color.name;
  if (patch.colorId !== undefined && patch.colorId !== row.colorId) {
    const c = await prisma.mockupColor.findUnique({ where: { id: patch.colorId } });
    if (!c) throw new UploadError("Renk bulunamadı.");
    data.colorId = c.id;
    colorName = c.name;
  }
  if (patch.garmentType !== undefined) {
    const g = patch.garmentType.trim();
    if (g.length > MAX_VIEW_LENGTH) throw new UploadError(`Tişört türü en fazla ${MAX_VIEW_LENGTH} karakter olmalı.`);
    data.garmentType = g;
  }
  if (patch.ageGroup !== undefined) data.ageGroup = asMockupAge(patch.ageGroup);
  if (patch.angle !== undefined) data.angle = asAngle(patch.angle);
  if (patch.categories !== undefined) data.categories = JSON.stringify(cleanSelection(patch.categories).slice(0, 10));
  if (patch.themes !== undefined) data.themes = JSON.stringify(cleanSelection(patch.themes).slice(0, 10));
  if (patch.modelIds !== undefined) data.modelIds = JSON.stringify(await existingModelIds(patch.modelIds));
  const cur = mockupFieldsOf(row);
  const sel = { genders: cur.genders as string[], placements: cur.placements as string[], views: cur.views as string[] };
  for (const k of ["genders", "placements", "views"] as const) {
    const raw = patch[k];
    if (raw === undefined) continue;
    const list = cleanSelection(raw);
    if (list.length > 10 || list.some((x) => x.length > MAX_VIEW_LENGTH)) throw new UploadError("Seçimler en fazla 10 değer ve 40 karakter olabilir.");
    sel[k] = list;
    data[k] = JSON.stringify(list);
  }
  if (patch.views !== undefined) data.viewLabel = viewLabelOf(sel.views);
  let viewNote = row.viewNote;
  if (patch.viewNote !== undefined) {
    const note = patch.viewNote.trim();
    if (note.length > MAX_VIEW_LENGTH) throw new UploadError(`Açıklama en fazla ${MAX_VIEW_LENGTH} karakter olmalı.`);
    viewNote = data.viewNote = note;
  }
  if (patch.printAreas !== undefined) data.printAreas = JSON.stringify(sanitizePrintAreas(patch.printAreas));

  const nameChanged = ["colorId", "garmentType", "genders", "placements", "views", "viewNote"].some((k) => k in data);
  if (nameChanged) {
    const siblings = await prisma.libraryMockup.findMany({ where: { NOT: { id } }, select: { fileName: true } });
    data.fileName = uniqueFileName(mockupFileName({ colorValue: colorName, garmentType: data.garmentType ?? row.garmentType, ...sel, viewNote }, row.mimeType), siblings.map((s) => s.fileName));
  }
  await prisma.libraryMockup.update({ where: { id }, data });
  if (data.fileName && row.driveFileId) await renameInDrive([{ driveFileId: row.driveFileId, to: data.fileName }]);
  return getLibraryState();
}

/**
 * Bir mockup'in baski kutularini kutuphanede secilen diger mockup'lara uygular: hedeflerin kutulari TAMAMEN degistirilir
 * (rol, aci, quad, golge, kirisiklik, boyut/mini, hiza dahil; koordinatlar oransal oldugu icin dogrudan kopyalanir).
 */
export async function applyBoxesToLibraryMockups(sourceId: string, areas: PrintArea[], targetIds: string[]): Promise<{ state: LibraryState; updated: number }> {
  const source = await prisma.libraryMockup.findUnique({ where: { id: sourceId }, select: { id: true } });
  if (!source) throw new UploadError("Mockup bulunamadı.");
  const all = await prisma.libraryMockup.findMany({ select: { id: true } });
  const valid = validBoxCopyTargets(sourceId, targetIds, new Set(all.map((a) => a.id)));
  if (valid.length === 0) throw new UploadError("Geçerli hedef mockup seçilmedi.");
  await prisma.$transaction(valid.map((id) => prisma.libraryMockup.update({ where: { id }, data: { printAreas: JSON.stringify(copyBoxesForTarget(areas)) } })));
  return { state: await getLibraryState(), updated: valid.length };
}

// --- Profil baglantilari ---------------------------------------------------------------------

/** Profile bagli mockup'lar (profil formunda salt okunur gorunum; mockup uretimi de ayni cozumlemeyi kullanir). */
export async function getLinkedMockupDTOs(profileId: string): Promise<BlankMockupDTO[]> {
  const links = await prisma.profileMockupLink.findMany({ where: { profileId }, include: { libraryMockup: { include: { color: true } } }, orderBy: [{ rank: "asc" }, { createdAt: "asc" }] });
  return links.map((l) => {
    const m = l.libraryMockup;
    const f = mockupFieldsOf(m);
    return {
      id: m.id,
      colorValue: effectiveColorValue(l.colorValue, m.color.name),
      colorName: m.color.name,
      garmentType: m.garmentType,
      viewLabel: m.viewLabel || viewLabelOf(f.views),
      genders: [...f.genders],
      placements: [...f.placements],
      views: [...f.views],
      viewNote: m.viewNote,
      rank: l.rank,
      fileName: m.fileName,
      originalName: m.originalName,
      mimeType: m.mimeType,
      sizeBytes: m.sizeBytes,
      width: m.width,
      height: m.height,
      status: m.status as MediaStatus,
      driveMissing: m.status === "failed" && Boolean(m.driveFileId),
      printAreas: parsePrintAreas(m.printAreas),
    };
  });
}

/** Mockup uretimi: profile bagli, yuklenmis kutuphane mockup'lari (etkin renk degeriyle). */
export async function getLinkedMockupsForGeneration(profileId: string) {
  const links = await prisma.profileMockupLink.findMany({ where: { profileId }, include: { libraryMockup: { include: { color: true } } } });
  return resolveLinkedMockups(
    links.map((l) => ({
      linkColorValue: l.colorValue,
      linkRank: l.rank,
      linkIsPrimary: l.isPrimary,
      mockup: { ...l.libraryMockup, colorName: l.libraryMockup.color.name },
    })),
  );
}

/**
 * Mockup'lari profile baglar (var olanlar atlanir; sira sona eklenir). Eklenen sayiyi doner.
 * `profileColor` verilirse mockup bu PROFIL rengine baglanir: mockup rengi adi farkliysa baglantiya gecersiz kilma degeri yazilir.
 */
export async function linkMockupsToProfile(profileId: string, mockupIds: string[], profileColor?: string | null): Promise<number> {
  const profile = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { id: true } });
  if (!profile) throw new UploadError("Profil bulunamadı.");
  const have = new Set((await prisma.profileMockupLink.findMany({ where: { profileId }, select: { libraryMockupId: true } })).map((l) => l.libraryMockupId));
  const requested = [...new Set(mockupIds)];
  const found = await prisma.libraryMockup.findMany({ where: { id: { in: requested } }, select: { id: true, color: { select: { name: true } } } });
  const colorNameOf = new Map(found.map((m) => [m.id, m.color.name]));
  const valid = requested.filter((id) => colorNameOf.has(id) && !have.has(id)); // istek sirasi korunur
  const last = await prisma.profileMockupLink.aggregate({ where: { profileId }, _max: { rank: true } });
  let rank = last._max.rank ?? 0;
  for (const id of valid) {
    const colorValue = profileColor ? overrideFor(profileColor, colorNameOf.get(id) ?? "") : null;
    await prisma.profileMockupLink.create({ data: { profileId, libraryMockupId: id, rank: ++rank, colorValue } });
  }
  return valid.length;
}

/** Profilin baglantilari (sirali). */
export async function getProfileLinks(profileId: string): Promise<ProfileLinkDTO[]> {
  const rows = await prisma.profileMockupLink.findMany({ where: { profileId }, select: { libraryMockupId: true, colorValue: true, rank: true, isPrimary: true } });
  return sortLinks(rows.map((r) => ({ mockupId: r.libraryMockupId, colorValue: r.colorValue, rank: r.rank, isPrimary: r.isPrimary })));
}

/** Otomatik eslestirme plani (sunucu tarafi, guncel veriyle): adi profil rengine esit, bagli olmayan, yuklenmis mockup'lar. */
export async function planProfileAutoMatch(profileId: string, profileColors: string[]): Promise<AutoMatchItem[]> {
  const [links, mockups] = await Promise.all([
    prisma.profileMockupLink.findMany({ where: { profileId }, select: { libraryMockupId: true } }),
    prisma.libraryMockup.findMany({ select: { id: true, status: true, color: { select: { name: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  return planAutoMatch(profileColors, mockups.map((m) => ({ id: m.id, status: m.status, colorName: m.color.name })), new Set(links.map((l) => l.libraryMockupId)));
}

/** Plani uygular; eklenen baglanti sayisini doner. */
export async function autoMatchProfile(profileId: string, profileColors: string[]): Promise<number> {
  const plan = await planProfileAutoMatch(profileId, profileColors);
  let added = 0;
  for (const color of [...new Set(plan.map((p) => p.colorValue))]) {
    added += await linkMockupsToProfile(profileId, plan.filter((p) => p.colorValue === color).map((p) => p.mockupId), color);
  }
  return added;
}

/** Baglantiyi AYNI renk grubu icinde bir adim yukari/asagi alir; tum siralar 1..n olarak yeniden yazilir. */
export async function moveProfileLink(profileId: string, mockupId: string, dir: "up" | "down"): Promise<void> {
  const [links, mockups] = await Promise.all([
    getProfileLinks(profileId),
    prisma.libraryMockup.findMany({ where: { links: { some: { profileId } } }, select: { id: true, color: { select: { name: true } } } }),
  ]);
  const nameOf = new Map(mockups.map((m) => [m.id, m.color.name]));
  const order = reorderWithinGroup(links, (l) => effectiveColorValue(l.colorValue, nameOf.get(l.mockupId) ?? ""), mockupId, dir);
  await prisma.$transaction(order.map((id, i) => prisma.profileMockupLink.updateMany({ where: { profileId, libraryMockupId: id }, data: { rank: i + 1 } })));
}

export async function unlinkMockupFromProfile(profileId: string, mockupId: string): Promise<void> {
  await prisma.profileMockupLink.deleteMany({ where: { profileId, libraryMockupId: mockupId } });
}

/** Baglantinin profil rengi degerini ayarlar (null = mockup rengi adi). */
export async function setLinkColorValue(profileId: string, mockupId: string, colorValue: string | null): Promise<void> {
  const res = await prisma.profileMockupLink.updateMany({ where: { profileId, libraryMockupId: mockupId }, data: { colorValue: colorValue && colorValue.trim() ? colorValue.trim() : null } });
  if (res.count === 0) throw new UploadError("Bağlantı bulunamadı.");
}

/**
 * "Ana gorsel" isareti: profil + ETKIN RENK basina en fazla bir baglanti. Ana yapilirken ayni renk grubundaki diger ana gorseller
 * temizlenir; `primary=false` yalnizca bu baglantinin isaretini kaldirir.
 */
export async function setLinkPrimary(profileId: string, mockupId: string, primary: boolean): Promise<void> {
  const [links, mockups] = await Promise.all([
    getProfileLinks(profileId),
    prisma.libraryMockup.findMany({ where: { links: { some: { profileId } } }, select: { id: true, color: { select: { name: true } } } }),
  ]);
  if (!links.some((l) => l.mockupId === mockupId)) throw new UploadError("Bağlantı bulunamadı.");
  const nameOf = new Map(mockups.map((m) => [m.id, m.color.name]));
  const clear = primary ? primaryClearIds(links, (l) => effectiveColorValue(l.colorValue, nameOf.get(l.mockupId) ?? ""), mockupId) : [];
  await prisma.$transaction([
    ...(clear.length > 0 ? [prisma.profileMockupLink.updateMany({ where: { profileId, libraryMockupId: { in: clear } }, data: { isPrimary: false } })] : []),
    prisma.profileMockupLink.updateMany({ where: { profileId, libraryMockupId: mockupId }, data: { isPrimary: primary } }),
  ]);
}

/** Kucuk resim yolu icin: kimlikten Drive dosyasi. */
export async function getLibraryMockupDriveInfo(id: string): Promise<{ driveFileId: string; mimeType: string } | null> {
  const b = await prisma.libraryMockup.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true } });
  return b?.driveFileId ? { driveFileId: b.driveFileId, mimeType: b.mimeType } : null;
}

export { DriveError };
