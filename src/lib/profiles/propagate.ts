// Profil -> ilan yayilimi: SAF plan/fark modulu (veritabani yok; istemci ve sunucuda kullanilabilir).
//
// Yayilan gruplar yalnizca ikisidir:
//   pricing : baz fiyat, fiyat kipi (priceVaryOn), beden grubu/renk/hucre fiyatlari ve etkin-devre disi kombinasyonlar (hepsi
//             priceMatrix'e islenir), Beden x Renk varyasyonlari (SKU murekkep tonuna gore suzulmus), ilan fiyati
//   media   : sabit gorseller (source="fixed") + ilan videosu
// Baslik, aciklama, etiketler, Etsy ayarlari vb. yayilmaz. Elle duzenlenen grup ilanda KILITLIDIR ve atlanir.
import {
  LOCK_GROUPS,
  PRICE_VARY_LABELS,
  inferListingPriceVaryOn,
  type LockGroup,
  type PriceMatrixEntry,
  type PriceVaryOn,
} from "@/lib/listing-types";
import { buildProfilePricing, type PricingProfile, type ProfilePricing } from "./build-listing";

// --- Kilit gruplari --------------------------------------------------------------------

export { LOCK_GROUPS, type LockGroup };

export const LOCK_LABELS: Record<LockGroup, string> = {
  pricing: "Fiyat elle düzenlendi",
  media: "Görseller elle düzenlendi",
};

export function parseLockedGroups(value: string | null | undefined): LockGroup[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return LOCK_GROUPS.filter((g) => parsed.includes(g));
  } catch {
    return [];
  }
}

export function serializeLockedGroups(groups: readonly LockGroup[]): string {
  return JSON.stringify(LOCK_GROUPS.filter((g) => groups.includes(g)));
}

// --- Girdi tipleri ----------------------------------------------------------------------

export type PropagationMedia = {
  position: "before" | "after";
  /** Yuklenmis sabit fotograflarin Drive kimlikleri (profil sirasiyla) */
  photoDriveIds: string[];
  videoDriveFileId: string | null;
};

export type PropagationVariation = {
  propertyName: string;
  value: string;
  /** sent; null = ilan fiyati */
  price: number | null;
  quantity: number | null;
  sku: string | null;
  isEnabled: boolean;
};

export type PropagationImage = {
  id: string;
  url: string;
  driveFileId: string | null;
  source: string;
  rank: number;
};

export type PropagationListing = {
  id: string;
  /** Gorunen ad: SKU kodu */
  label: string;
  /** SKU murekkep tonu (yoksa "any") */
  inkTone: string;
  price: number;
  variations: PropagationVariation[];
  priceMatrix: PriceMatrixEntry[];
  /** Ilanin fiyat kipi; yok/null = fiyat matrisinden cikar (eski ilan) */
  priceVaryOn?: PriceVaryOn | null;
  images: PropagationImage[];
  videoDriveFileId: string | null;
  lockedGroups: readonly LockGroup[];
};

// --- Yardimcilar -------------------------------------------------------------------------

const SEP = "\u0001";
export const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;
const keyLabel = (keys: readonly string[]): string => keys.join("/");

function groupValues(vars: readonly { propertyName: string; value: string }[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const v of vars) {
    const arr = out.get(v.propertyName) ?? [];
    arr.push(v.value);
    out.set(v.propertyName, arr);
  }
  return out;
}

/** Grup adi -> "deger|etkin fiyat" dizisi (fiyatsiz deger ilan fiyatini kullanir). */
function effectiveSignature(
  vars: readonly { propertyName: string; value: string; price: number | null }[],
  listingPrice: number,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const v of vars) {
    const arr = out.get(v.propertyName) ?? [];
    arr.push(`${v.value}${SEP}${v.price ?? listingPrice}`);
    out.set(v.propertyName, arr);
  }
  return out;
}

function sameSignature(a: Map<string, string[]>, b: Map<string, string[]>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, arr] of a) {
    const other = b.get(k);
    if (!other || other.length !== arr.length || other.some((x, i) => x !== arr[i])) return false;
  }
  return true;
}

function matrixMap(entries: readonly PriceMatrixEntry[]): Map<string, number> {
  return new Map(entries.map((e) => [e.keys.join(SEP), e.priceCents]));
}

/** Anahtar -> etkin mi (enabled yoksa etkin). */
function enabledMap(entries: readonly PriceMatrixEntry[]): Map<string, boolean> {
  return new Map(entries.map((e) => [e.keys.join(SEP), e.enabled !== false]));
}

/** Fiyat kipi gosterimi (null = otomatik/eski). */
const modeLabel = (m: PriceVaryOn | null): string => (m ? PRICE_VARY_LABELS[m] : "Otomatik");

// --- Elle duzenleme tespiti ----------------------------------------------------------------

export type StoredEditState = {
  price: number;
  variations: readonly { propertyName: string; value: string; price: number | null }[];
  priceMatrix: readonly PriceMatrixEntry[];
  /** Saklanan fiyat kipi (yok = null) */
  priceVaryOn?: PriceVaryOn | null;
  /** Rank sirasiyla gorsel adresleri */
  imageUrls: readonly string[];
};

export type IncomingEdit = {
  priceCents?: number;
  variations?: readonly { propertyName: string; value: string; price: number | null }[];
  priceMatrix?: readonly PriceMatrixEntry[];
  /** Gelen fiyat kipi (undefined = degismiyor) */
  priceVaryOn?: PriceVaryOn | null;
  imageUrls?: readonly string[];
};

/**
 * Gelen (elle) degerler saklananlardan ANLAMLI olarak farkliysa kilitlenecek gruplari dondurur.
 * Toplu duzenleme tum alanlari tekrar gonderdigi icin degismeyen deger kilit olusturmaz:
 * fiyatsiz varyasyon ile ilan fiyatina esit fiyatli varyasyon ayni sayilir, grup sirasi onemsizdir.
 */
export function detectManualEdits(stored: StoredEditState, incoming: IncomingEdit): LockGroup[] {
  const out: LockGroup[] = [];

  const incomingPrice = incoming.priceCents ?? stored.price;
  let pricingEdited = incomingPrice !== stored.price;
  if (!pricingEdited && incoming.variations !== undefined) {
    pricingEdited = !sameSignature(
      effectiveSignature(stored.variations, stored.price),
      effectiveSignature(incoming.variations, incomingPrice),
    );
  }
  if (!pricingEdited && incoming.priceMatrix !== undefined) {
    const a = matrixMap(stored.priceMatrix);
    const b = matrixMap(incoming.priceMatrix);
    pricingEdited = a.size !== b.size || [...a].some(([k, v]) => b.get(k) !== v);
    if (!pricingEdited) {
      // Etkin/devre disi degisimi de fiyat duzenlemesidir
      const ea = enabledMap(stored.priceMatrix);
      const eb = enabledMap(incoming.priceMatrix);
      pricingEdited = [...ea].some(([k, v]) => eb.get(k) !== v);
    }
  }
  if (!pricingEdited && incoming.priceVaryOn !== undefined) {
    // Kayitli kip yoksa matristen cikarilan kip esas alinir: "ayni sey" acikca yazilirsa kilit olusmaz.
    const storedEff = stored.priceVaryOn ?? inferListingPriceVaryOn(stored.priceMatrix);
    const incomingEff = incoming.priceVaryOn ?? inferListingPriceVaryOn(incoming.priceMatrix ?? stored.priceMatrix);
    pricingEdited = storedEff !== incomingEff;
  }
  if (pricingEdited) out.push("pricing");

  if (incoming.imageUrls !== undefined) {
    const a = stored.imageUrls;
    const b = incoming.imageUrls;
    if (a.length !== b.length || a.some((u, i) => u !== b[i])) out.push("media");
  }
  return out;
}

// --- Fiyat grubu --------------------------------------------------------------------------

export type PricingDiff = {
  /** Profilden gelmesi gereken degerler */
  desired: ProfilePricing;
  /** Ilanin degeri istenenden farkli mi */
  changed: boolean;
  /** Ilan fiyati / hucre fiyatlari / fiyat kipi / etkin-devre disi kombinasyonlar degisiyor */
  priceChanged: boolean;
  /** Fiyat kipi degisiyor */
  modeChanged: boolean;
  /** Etkin/devre disi kombinasyonlar degisiyor */
  enabledChanged: boolean;
  /** Beden/renk eklenip cikiyor ya da sirasi/grup adi degisiyor */
  variationsChanged: boolean;
  /** Uygulanamaz (ornegin SKU tonuna uyan renk kalmadi) */
  blockedReason: string | null;
  lines: string[];
};

const MAX_CELL_LINES = 4;

export function diffPricing(profile: PricingProfile, listing: PropagationListing): PricingDiff {
  const desired = buildProfilePricing(profile, listing.inkTone);
  const lines: string[] = [];

  const storedGroups = groupValues(listing.variations);
  const desiredGroups = groupValues(desired.variations.map((v) => ({ propertyName: v.propertyName, value: v.value })));

  // Beden/renk degerleri
  const storedKeys = new Set(listing.variations.map((v) => `${v.propertyName}${SEP}${v.value}`));
  const desiredKeys = new Set(desired.variations.map((v) => `${v.propertyName}${SEP}${v.value}`));
  const added = desired.variations.filter((v) => !storedKeys.has(`${v.propertyName}${SEP}${v.value}`));
  const removed = listing.variations.filter((v) => !desiredKeys.has(`${v.propertyName}${SEP}${v.value}`));
  const orderDiffers =
    added.length === 0 &&
    removed.length === 0 &&
    [...desiredGroups].some(([name, vals]) => {
      const cur = storedGroups.get(name);
      return !cur || cur.length !== vals.length || cur.some((x, i) => x !== vals[i]);
    });
  const variationsChanged = added.length > 0 || removed.length > 0 || orderDiffers || storedGroups.size !== desiredGroups.size;
  if (added.length > 0 || removed.length > 0) {
    lines.push([...added.map((v) => `+${v.value}`), ...removed.map((v) => `−${v.value}`)].join(", "));
  }
  if (orderDiffers) lines.push("Beden/renk sırası değişiyor");

  // Fiyatlar
  const storedMatrix = matrixMap(listing.priceMatrix);
  const desiredMatrix = matrixMap(desired.priceMatrix);
  const cellChanges: { keys: string[]; from: number; to: number }[] = [];
  for (const e of desired.priceMatrix) {
    const from = storedMatrix.get(e.keys.join(SEP));
    if (from !== undefined && from !== e.priceCents) cellChanges.push({ keys: e.keys, from, to: e.priceCents });
  }
  const matrixShapeDiffers =
    !variationsChanged &&
    (storedMatrix.size !== desiredMatrix.size || [...desiredMatrix.keys()].some((k) => !storedMatrix.has(k)));
  const listingPriceChanged = listing.price !== desired.priceCents;
  const variationPriceChanged =
    !variationsChanged &&
    !sameSignature(
      effectiveSignature(listing.variations, listing.price),
      effectiveSignature(
        desired.variations.map((v) => ({ propertyName: v.propertyName, value: v.value, price: v.priceCents })),
        desired.priceCents,
      ),
    );

  // Fiyat kipi
  const fromMode = listing.priceVaryOn ?? null;
  const toMode = desired.priceVaryOn ?? null;
  const modeChanged = fromMode !== toMode;
  if (modeChanged) lines.push(`Fiyat kipi: ${modeLabel(fromMode)} → ${modeLabel(toMode)}`);

  // Etkin / devre disi kombinasyonlar (yalnizca iki tarafta da bulunan kombinasyonlar karsilastirilir)
  const storedEnabled = enabledMap(listing.priceMatrix);
  const desiredEnabled = enabledMap(desired.priceMatrix);
  let enabledDiffCount = 0;
  for (const [k, on] of desiredEnabled) {
    const was = storedEnabled.get(k);
    if (was !== undefined && was !== on) enabledDiffCount++;
  }
  const enabledChanged = enabledDiffCount > 0;
  if (enabledChanged) {
    const fromOn = [...storedEnabled.values()].filter(Boolean).length;
    const toOn = [...desiredEnabled.values()].filter(Boolean).length;
    lines.push(
      fromOn !== toOn
        ? `Etkin kombinasyon ${fromOn} → ${toOn}`
        : `${enabledDiffCount} kombinasyonun etkin durumu değişiyor`,
    );
  }
  const priceChanged =
    listingPriceChanged || cellChanges.length > 0 || matrixShapeDiffers || variationPriceChanged || modeChanged || enabledChanged;

  if (listingPriceChanged) lines.push(`Fiyat ${money(listing.price)} → ${money(desired.priceCents)}`);
  for (const c of cellChanges.slice(0, MAX_CELL_LINES)) lines.push(`${keyLabel(c.keys)} ${money(c.from)} → ${money(c.to)}`);
  if (cellChanges.length > MAX_CELL_LINES) lines.push(`… ve ${cellChanges.length - MAX_CELL_LINES} hücre daha`);
  if (lines.length === 0 && (matrixShapeDiffers || variationPriceChanged)) lines.push("Fiyat tablosu yeniden oluşturulacak");

  const blockedReason =
    profile.colors.length > 0 && desired.colorCount === 0
      ? "SKU mürekkebine uyan renk kalmadı"
      : desired.priceMatrix.length > 0 && !desired.priceMatrix.some((e) => e.enabled !== false)
        ? "Etkin beden/renk kombinasyonu kalmadı"
        : null;

  return {
    desired,
    changed: priceChanged || variationsChanged,
    priceChanged,
    modeChanged,
    enabledChanged,
    variationsChanged,
    blockedReason,
    lines,
  };
}

// --- Medya grubu --------------------------------------------------------------------------

/** Etsy ilan basina en fazla 20 gorsel */
export const MAX_IMAGES = 20;

export type DesiredImage =
  | { kind: "keep"; id: string; rank: number }
  | { kind: "new"; driveFileId: string; rank: number };

export type MediaDiff = {
  changed: boolean;
  photosChanged: boolean;
  videoChanged: boolean;
  /** Ilanin yeni gorsel sirasi (mockup'lar ve sirasi aynen korunur) */
  desiredImages: DesiredImage[];
  /** Kaldirilacak sabit gorsel satirlari */
  removeIds: string[];
  desiredVideo: string | null;
  blockedReason: string | null;
  lines: string[];
};

export function diffMedia(media: PropagationMedia, listing: PropagationListing): MediaDiff {
  const current = [...listing.images].sort((a, b) => a.rank - b.rank);
  const others = current.filter((i) => i.source !== "fixed");
  const existingFixed = current.filter((i) => i.source === "fixed");

  const pool = new Map<string, PropagationImage[]>();
  for (const f of existingFixed) {
    if (!f.driveFileId) continue;
    pool.set(f.driveFileId, [...(pool.get(f.driveFileId) ?? []), f]);
  }
  const used = new Set<string>();
  const fixedDesired: ({ kind: "keep"; id: string } | { kind: "new"; driveFileId: string })[] = media.photoDriveIds.map(
    (driveFileId) => {
      const hit = pool.get(driveFileId)?.find((f) => !used.has(f.id));
      if (hit) {
        used.add(hit.id);
        return { kind: "keep", id: hit.id };
      }
      return { kind: "new", driveFileId };
    },
  );
  const removed = existingFixed.filter((f) => !used.has(f.id));
  const otherDesired = others.map((o) => ({ kind: "keep" as const, id: o.id }));
  const sequence = media.position === "before" ? [...fixedDesired, ...otherDesired] : [...otherDesired, ...fixedDesired];
  const desiredImages: DesiredImage[] = sequence.map((x, i) => ({ ...x, rank: i + 1 }));

  const currentIds = current.map((i) => i.id);
  const desiredIds = desiredImages.map((x) => (x.kind === "keep" ? x.id : null));
  const addedCount = fixedDesired.filter((x) => x.kind === "new").length;
  const orderDiffers =
    addedCount === 0 &&
    removed.length === 0 &&
    (currentIds.length !== desiredIds.length || currentIds.some((id, i) => id !== desiredIds[i]));
  const photosChanged = addedCount > 0 || removed.length > 0 || orderDiffers;

  const curVideo = listing.videoDriveFileId ?? null;
  const videoChanged = curVideo !== media.videoDriveFileId;

  const lines: string[] = [];
  if (addedCount > 0) lines.push(`+${addedCount} sabit görsel`);
  if (removed.length > 0) lines.push(`−${removed.length} sabit görsel`);
  if (orderDiffers) lines.push(media.position === "before" ? "Sabit görseller mockup'lardan öne alınacak" : "Sabit görseller mockup'lardan sonraya alınacak");
  if (videoChanged) lines.push(curVideo === null ? "Video eklenecek" : media.videoDriveFileId === null ? "Video kaldırılacak" : "Video değişecek");

  const blockedReason =
    photosChanged && desiredImages.length > MAX_IMAGES ? `Etsy ${MAX_IMAGES} görsel sınırını aşar (${desiredImages.length})` : null;

  return {
    changed: photosChanged || videoChanged,
    photosChanged,
    videoChanged,
    desiredImages,
    removeIds: removed.map((r) => r.id),
    desiredVideo: media.videoDriveFileId,
    blockedReason,
    lines,
  };
}

// --- Birlesik plan --------------------------------------------------------------------------

export type GroupPlan<D> = {
  locked: boolean;
  diff: D;
  /** Kilitsiz, farkli ve uygulanabilir: yazilacak */
  apply: boolean;
  /** Kilitli oldugu icin atlanan bir fark var */
  skippedLocked: boolean;
};

export type ListingPlan = {
  listingId: string;
  label: string;
  pricing: GroupPlan<PricingDiff>;
  media: GroupPlan<MediaDiff>;
  /** En az bir grup yazilacak */
  hasChanges: boolean;
  /** Fark var ama kilit nedeniyle atlanacak */
  hasLockedSkip: boolean;
  /** Fark var ama uygulanamiyor (renk kalmadi / gorsel siniri) */
  blockedReasons: string[];
};

export function planListing(profile: PricingProfile, media: PropagationMedia, listing: PropagationListing): ListingPlan {
  const pDiff = diffPricing(profile, listing);
  const mDiff = diffMedia(media, listing);
  const pLocked = listing.lockedGroups.includes("pricing");
  const mLocked = listing.lockedGroups.includes("media");
  const blockedReasons: string[] = [];
  const pBlocked = pDiff.changed && pDiff.blockedReason !== null && !pLocked;
  const mBlocked = mDiff.changed && mDiff.blockedReason !== null && !mLocked;
  if (pBlocked) blockedReasons.push(`Fiyat/varyasyon: ${pDiff.blockedReason}`);
  if (mBlocked) blockedReasons.push(`Görseller: ${mDiff.blockedReason}`);
  const pricing: GroupPlan<PricingDiff> = {
    locked: pLocked,
    diff: pDiff,
    apply: !pLocked && pDiff.changed && !pBlocked,
    skippedLocked: pLocked && pDiff.changed,
  };
  const mediaPlan: GroupPlan<MediaDiff> = {
    locked: mLocked,
    diff: mDiff,
    apply: !mLocked && mDiff.changed && !mBlocked,
    skippedLocked: mLocked && mDiff.changed,
  };
  return {
    listingId: listing.id,
    label: listing.label,
    pricing,
    media: mediaPlan,
    hasChanges: pricing.apply || mediaPlan.apply,
    hasLockedSkip: pricing.skippedLocked || mediaPlan.skippedLocked,
    blockedReasons,
  };
}

export type PropagationSummary = {
  /** Profile bagli ilan sayisi */
  linked: number;
  /** En az bir grubu degisecek ilan */
  affected: number;
  priceListings: number;
  variationListings: number;
  mediaListings: number;
  /** Kilit nedeniyle (en az bir grubu) atlanacak ilan */
  lockedSkipped: number;
  /** Uygulanamayan ilan */
  blocked: number;
};

export function summarizePlans(plans: readonly ListingPlan[]): PropagationSummary {
  return {
    linked: plans.length,
    affected: plans.filter((p) => p.hasChanges).length,
    priceListings: plans.filter((p) => p.pricing.apply && p.pricing.diff.priceChanged).length,
    variationListings: plans.filter((p) => p.pricing.apply && p.pricing.diff.variationsChanged).length,
    mediaListings: plans.filter((p) => p.media.apply).length,
    lockedSkipped: plans.filter((p) => p.hasLockedSkip).length,
    blocked: plans.filter((p) => p.blockedReasons.length > 0).length,
  };
}

export function planProfile(
  profile: PricingProfile,
  media: PropagationMedia,
  listings: readonly PropagationListing[],
): { plans: ListingPlan[]; summary: PropagationSummary } {
  const plans = listings.map((l) => planListing(profile, media, l));
  return { plans, summary: summarizePlans(plans) };
}
