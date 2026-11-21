// Geri yukleme CAKISMA cozumu (SAF). Veritabani durumu `RestoreState` ile verilir; sonuc ya duzeltilmis snapshot
// (+ uyarilar) ya da kullaniciya gosterilecek Turkce hatadir. Hata durumunda hicbir sey yazilmaz.
import { formatSkuCode, pickFreeSkuNumbers } from "@/lib/sections/code";
import { TABLE_ORDER, rowsOf, type Row, type Snapshot, type TableName, type TrashKind } from "./model";

export type RestoreState = {
  /** Snapshot'taki kimliklerden veritabaninda ZATEN var olanlar */
  existingIds: Partial<Record<TableName, Set<string>>>;
  sectionNames: Set<string>;
  sectionCodes: Set<string>;
  sectionEtsyIds: Set<string>;
  /** Snapshot satirlarinin basvurdugu ve veritabaninda var olan ust kayitlar */
  sectionIds: Set<string>;
  skuIds: Set<string>;
  profileIds: Set<string>;
  listingIds: Set<string>;
  skuCodes: Set<string>;
  /** "sectionId:number" */
  skuNumberKeys: Set<string>;
  /** Bölüm kimliği -> o bölümde şu an kullanılan SKU numaraları (boş numara seçmek için) */
  sectionSkuNumbers: Record<string, number[]>;
  /** Bölüm kimliği -> bölüm kodu (veritabanındaki bölümler) */
  sectionCodeById: Record<string, string>;
  profileNames: Set<string>;
  listingEtsyIds: Set<string>;
  /** "skuId:profileId" */
  listingSkuProfileKeys: Set<string>;
  /** Snapshot'taki Drive dosyalarindan baska bir kayda bagli olanlar */
  driveFileIdsTaken: Set<string>;
  /** Ilan kimligi -> mevcut en buyuk gorsel sirasi */
  imageMaxRank: Record<string, number>;
};

export function emptyRestoreState(): RestoreState {
  return {
    existingIds: {},
    sectionNames: new Set(),
    sectionCodes: new Set(),
    sectionEtsyIds: new Set(),
    sectionIds: new Set(),
    skuIds: new Set(),
    profileIds: new Set(),
    listingIds: new Set(),
    skuCodes: new Set(),
    skuNumberKeys: new Set(),
    sectionSkuNumbers: {},
    sectionCodeById: {},
    profileNames: new Set(),
    listingEtsyIds: new Set(),
    listingSkuProfileKeys: new Set(),
    driveFileIdsTaken: new Set(),
    imageMaxRank: {},
  };
}

export type RestoreResult = { ok: true; snapshot: Snapshot; warnings: string[] } | { ok: false; error: string };

export const RESTORED_SUFFIX = " (geri yüklendi)";
const SECTION_NAME_MAX = 24;

function suffixed(name: string, taken: Set<string>, max: number | null): string {
  for (let n = 1; n < 100; n++) {
    const tag = n === 1 ? RESTORED_SUFFIX : ` (geri yüklendi ${n})`;
    const base = max ? name.slice(0, Math.max(1, max - tag.length)) : name;
    const candidate = `${base}${tag}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${name}${RESTORED_SUFFIX}`;
}

/** Etsy'ye hic gonderilmemis gibi: kimlik/senkron/video alanlari temizlenir. */
export function markNeverSent(row: Row): Row {
  return {
    ...row,
    etsyListingId: null,
    etsyCreatedAt: null,
    syncStatus: "local",
    syncError: null,
    lastSyncedAt: null,
    state: "draft",
    pushLog: null,
    lastPushMode: null,
    etsyVideoId: null,
    etsyVideoDriveFileId: null,
    etsyMissingAt: null,
  };
}

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

export function resolveRestore(
  kind: TrashKind,
  snapshot: Snapshot,
  state: RestoreState,
  /** Etsy taslagi silinen yerel ilan kimlikleri */
  etsyDeletedListingIds: ReadonlySet<string>,
): RestoreResult {
  const warnings: string[] = [];
  const rows: Snapshot["rows"] = {};
  for (const t of TABLE_ORDER) if (snapshot.rows[t]) rows[t] = snapshot.rows[t]!.map((r) => ({ ...r }));
  const out: Snapshot = { ...snapshot, rows, patches: snapshot.patches.map((p) => ({ ...p, ids: [...p.ids] })) };
  const fail = (error: string): RestoreResult => ({ ok: false, error });

  // 0) Kimlik cakismasi (ayni kayit zaten var)
  for (const t of TABLE_ORDER) {
    const existing = state.existingIds[t];
    if (existing && existing.size > 0) return fail("Bu kayıt zaten mevcut; geri yüklenemez.");
  }

  const snapSectionIds = new Set(rowsOf(out, "Section").map((r) => str(r.id)));
  const snapSkuIds = new Set(rowsOf(out, "Sku").map((r) => str(r.id)));
  const snapProfileIds = new Set(rowsOf(out, "ListingProfile").map((r) => str(r.id)));
  const sectionExists = (id: string) => snapSectionIds.has(id) || state.sectionIds.has(id);
  const skuExists = (id: string) => snapSkuIds.has(id) || state.skuIds.has(id);
  const profileExists = (id: string) => snapProfileIds.has(id) || state.profileIds.has(id);

  // 1) Bolumler
  const sectionNames = new Set(state.sectionNames);
  for (const s of rowsOf(out, "Section")) {
    if (state.sectionCodes.has(str(s.code))) {
      return fail(
        `"${str(s.code)}" kodlu başka bir bölüm artık var; SKU kodları çakışacağı için geri yüklenemez. Önce o bölümün kodunu değiştirin veya silin.`,
      );
    }
    if (sectionNames.has(str(s.name))) {
      const name = suffixed(str(s.name), sectionNames, SECTION_NAME_MAX);
      warnings.push(`"${str(s.name)}" adlı bölüm zaten var; geri yüklenen bölüm "${name}" adıyla eklendi.`);
      s.name = name;
    }
    sectionNames.add(str(s.name));
    if (s.etsySectionId != null && state.sectionEtsyIds.has(str(s.etsySectionId))) {
      warnings.push(`"${str(s.name)}": Etsy bölüm bağlantısı başka bir bölümde kullanıldığı için kaldırıldı.`);
      s.etsySectionId = null;
    }
  }

  // 2) Profiller
  const profileNames = new Set(state.profileNames);
  for (const p of rowsOf(out, "ListingProfile")) {
    if (profileNames.has(str(p.name))) {
      const name = suffixed(str(p.name), profileNames, null);
      warnings.push(`"${str(p.name)}" adlı profil zaten var; geri yüklenen profil "${name}" adıyla eklendi.`);
      p.name = name;
    }
    profileNames.add(str(p.name));
  }

  // 3) SKU'lar ve alt kayitlar
  // Silinen SKU'nun numarası bu arada yeni bir tasarıma verilmiş olabilir (boşluklar doldurulur):
  // o durumda SKU bölümün ilk boş numarasıyla geri yüklenir ve kodu, dosya/mockup adları ve ilan SKU'ları buna göre değişir.
  const snapSectionCode = new Map(rowsOf(out, "Section").map((r) => [str(r.id), str(r.code)]));
  const usedBySection = new Map<string, Set<number>>();
  const usedIn = (sectionId: string) => {
    let set = usedBySection.get(sectionId);
    if (!set) {
      set = new Set(state.sectionSkuNumbers[sectionId] ?? []);
      usedBySection.set(sectionId, set);
    }
    return set;
  };
  const renamed = new Map<string, { from: string; to: string }>(); // skuId -> kod degisimi
  for (const s of rowsOf(out, "Sku")) {
    const sectionId = str(s.sectionId);
    if (!sectionExists(sectionId)) return fail("Bu SKU'nun bölümü silinmiş; önce bölümü Silinenler'den geri yükleyin.");
    const used = usedIn(sectionId);
    const number = Number(s.number);
    const taken = state.skuCodes.has(str(s.code)) || state.skuNumberKeys.has(`${sectionId}:${str(s.number)}`) || used.has(number);
    if (!taken) {
      used.add(number);
      continue;
    }
    const sectionCode = snapSectionCode.get(sectionId) ?? state.sectionCodeById[sectionId];
    if (!sectionCode) return fail(`"${str(s.code)}" için bölüm kodu bulunamadı; geri yüklenemez.`);
    const next = pickFreeSkuNumbers(used, 1)[0];
    const from = str(s.code);
    const to = formatSkuCode(sectionCode, next);
    used.add(next);
    s.number = next;
    s.code = to;
    if (str(s.displayName) === from) s.displayName = to;
    renamed.set(str(s.id), { from, to });
    warnings.push(
      `${from} numarası artık başka bir SKU'da; SKU ${to} olarak geri yüklendi. Drive'daki klasör/dosya adları için Ayarlar → Hepsini senkron et'i çalıştırın.`,
    );
  }
  if (renamed.size > 0) {
    const swap = (value: unknown, skuId: unknown): unknown => {
      const r = renamed.get(str(skuId));
      const v = str(value);
      return r && v.startsWith(r.from) ? `${r.to}${v.slice(r.from.length)}` : value;
    };
    for (const f of rowsOf(out, "SkuFile")) f.fileName = swap(f.fileName, f.skuId);
    for (const m of rowsOf(out, "GeneratedMockup")) m.fileName = swap(m.fileName, m.skuId);
    for (const l of rowsOf(out, "Listing")) {
      if (l.origin !== "imported" && l.sku != null) l.sku = swap(l.sku, l.skuId);
    }
  }
  for (const d of rowsOf(out, "SkuDesign")) {
    if (!skuExists(str(d.skuId))) return fail("Bu tasarımın SKU'su silinmiş; önce SKU'yu Silinenler'den geri yükleyin.");
  }
  for (const f of rowsOf(out, "SkuFile")) {
    if (!skuExists(str(f.skuId))) return fail("Dosyanın SKU'su silinmiş; önce SKU'yu geri yükleyin.");
  }
  const keptMockups: Row[] = [];
  for (const m of rowsOf(out, "GeneratedMockup")) {
    if (!skuExists(str(m.skuId))) {
      // Profil silinirken alinan mockup kayitlari: SKU artik yoksa bu kayitlar atlanir (profil yine de geri yuklenir).
      if (kind === "profile") continue;
      return fail("Mockup'ın SKU'su silinmiş; önce SKU'yu geri yükleyin.");
    }
    if (!profileExists(str(m.profileId))) return fail("Mockup'ın profili silinmiş; önce profili geri yükleyin.");
    keptMockups.push(m);
  }
  if (kind === "profile" && keptMockups.length !== rowsOf(out, "GeneratedMockup").length) {
    warnings.push(`${rowsOf(out, "GeneratedMockup").length - keptMockups.length} üretilmiş mockup kaydı, SKU'su silindiği için geri eklenmedi.`);
    out.rows.GeneratedMockup = keptMockups;
  }
  for (const t of ["ProfileMedia", "BlankMockup"] as const) {
    for (const r of rowsOf(out, t)) {
      if (!profileExists(str(r.profileId))) return fail("Dosyanın profili silinmiş; önce profili Silinenler'den geri yükleyin.");
    }
  }

  // 4) Drive dosyasi cakismasi
  for (const t of ["SkuFile", "GeneratedMockup", "ProfileMedia", "BlankMockup"] as const) {
    for (const r of rowsOf(out, t)) {
      if (r.driveFileId && state.driveFileIdsTaken.has(str(r.driveFileId))) {
        return fail(`"${str(r.fileName)}" Drive dosyası artık başka bir kayda bağlı; geri yüklenemez.`);
      }
    }
  }

  // 5) Ilanlar
  const skuProfileKeys = new Set(state.listingSkuProfileKeys);
  const unsentIds = new Set<string>();
  let dangling = 0;
  const listings = rowsOf(out, "Listing");
  for (let i = 0; i < listings.length; i++) {
    let row = listings[i];
    const id = str(row.id);
    if (etsyDeletedListingIds.has(id) && row.etsyListingId) {
      row = markNeverSent(row);
      unsentIds.add(id);
    } else if (row.etsyListingId && state.listingEtsyIds.has(str(row.etsyListingId))) {
      if (row.origin === "imported") {
        return fail(`"${str(row.title)}" ilanı Etsy'den yeniden içe aktarılmış; geri yüklenemez.`);
      }
      row = markNeverSent(row);
      unsentIds.add(id);
      warnings.push(`"${str(row.title)}": Etsy ilan kimliği başka bir kayıtta kullanıldığı için ilan Etsy'ye gönderilmemiş sayıldı.`);
    }
    if (row.sectionId && !sectionExists(str(row.sectionId))) {
      row.sectionId = null;
      dangling++;
    }
    if (row.skuId && !skuExists(str(row.skuId))) {
      row.skuId = null;
      dangling++;
    }
    if (row.profileId && !profileExists(str(row.profileId))) {
      row.profileId = null;
      dangling++;
    }
    if (row.skuId && row.profileId) {
      const key = `${str(row.skuId)}:${str(row.profileId)}`;
      if (skuProfileKeys.has(key)) {
        return fail(`"${str(row.title)}" ilanının SKU + profil çiftiyle başka bir ilan artık var; geri yüklenemez.`);
      }
      skuProfileKeys.add(key);
    }
    listings[i] = row;
  }
  if (dangling > 0) warnings.push(`${dangling} ilan bağlantısı (SKU/bölüm/profil) artık mevcut olmadığı için boş bırakıldı.`);

  // 6) Ilan gorselleri
  const replaceImages = kind === "design" || kind === "generatedMockup";
  const rank = { ...state.imageMaxRank };
  const images: Row[] = [];
  let droppedImages = 0;
  const sorted = [...rowsOf(out, "ListingImage")].sort((a, b) => Number(a.rank ?? 0) - Number(b.rank ?? 0));
  for (const im of sorted) {
    const lid = str(im.listingId);
    if (replaceImages) {
      if (!state.listingIds.has(lid)) {
        droppedImages++;
        continue;
      }
      rank[lid] = (rank[lid] ?? 0) + 1;
      images.push({ ...im, rank: rank[lid] });
    } else {
      images.push(unsentIds.has(lid) ? { ...im, etsyImageId: null } : im);
    }
  }
  if (sorted.length > 0) out.rows.ListingImage = images;
  if (droppedImages > 0) warnings.push(`${droppedImages} ilan görseli, ilan artık olmadığı için geri eklenmedi.`);

  return { ok: true, snapshot: out, warnings };
}
