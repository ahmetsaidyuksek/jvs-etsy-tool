// Etsy alan sinirlari: tek kaynak (limits.ts) ve onu kullanan semalar/dogrulayicilar.
// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/etsy/limits.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALT_TEXT_MAX,
  DROPDOWN_OPTIONS_MAX,
  IMAGES_MAX,
  MAX_DESIGNS_PER_SKU,
  MAX_PRODUCTS,
  MOCKUP_OUTPUT_MAX_SIDE,
  SECTION_TITLE_MAX,
  VARIATION_OPTIONS_MAX,
  VARIATION_VALUE_MAX,
  countShoutingWords,
  validateAltText,
  validateAttributeValue,
  validateDropdownOptions,
  validateInstructions,
  validateMaterial,
  validateMaterials,
  validatePriceUsd,
  validateProductCount,
  validateQuantity,
  validateQuestionText,
  validateSectionTitle,
  validateSku,
  validateStyle,
  validateStyles,
  validateTag,
  validateTags,
  validateTextCharLimit,
  validateTitle,
  validateVariationOptions,
  validateVariationValue,
  validateVideo,
} from "./limits";
import { WHEN_MADE, listingInputSchema, tagsSchema, materialsSchema, stylesSchema } from "../listing-types";
import { whenMadeLabel } from "./options";
import { personalizationConfigSchema, personalizationQuestionSchema, parsePersonalizationConfig } from "../personalization";
import { profileInputSchema, MAX_PRODUCTS as PROFILE_MAX_PRODUCTS } from "../profiles/types";
import { sectionNameSchema } from "../sections/types";
import { prepareUploadSchema, MAX_DESIGNS_PER_SKU as UPLOAD_MAX } from "../uploads/types";
import { prepareMediaSchema, MAX_LISTING_IMAGES, VIDEO_MIME_TYPES } from "../profile-media/types";
import { rowToListingInput, validateRow, emptyRow, type BulkRow } from "../bulk/columns";
import { OUTPUT_MAX_SIDE } from "../mockups/plan";
import { parseProfileRow, emptyProfileRow } from "../profiles/columns";

const ok = (e: string | null) => assert.equal(e, null);
const bad = (e: string | null, re?: RegExp) => {
  assert.notEqual(e, null);
  if (re) assert.match(e as string, re);
};

test("baslik: 1-140 characters", () => {
  ok(validateTitle("Retro Sunset Graphic Tee"));
  ok(validateTitle("a".repeat(140)));
  assert.equal(validateTitle(""), "Title is required");
  assert.equal(validateTitle("   "), "Title is required");
  bad(validateTitle("a".repeat(141)), /at most 140 characters/);
});

test("baslik: izinli karakterler (harf, rakam, noktalama, matematik, bosluk, ™©®) ve emoji yok", () => {
  ok(validateTitle("Café Ünïcode Ğüşiöç – Tee, 100 (Soft) 5-10 = ok ™ © ®"));
  ok(validateTitle("Sum + total"));
  bad(validateTitle("Cool shirt 😀"), /unsupported character/);
  bad(validateTitle("Star ★ tee"), /unsupported character/);
  bad(validateTitle("Line\nbreak"), /unsupported character/);
});

test("baslik: % : & + en fazla bir kez", () => {
  ok(validateTitle("Rock & Roll Tee"));
  ok(validateTitle("100% Cotton: Soft"));
  bad(validateTitle("Rock & Roll & Blues"), /"&" can be used at most once/);
  bad(validateTitle("50% off 20% more"), /"%" can be used at most once/);
  bad(validateTitle("A: B: C"), /":" can be used at most once/);
  bad(validateTitle("1 + 1 + 1"), /"\+" can be used at most once/);
});

test("etiket: 1-20, harf/rakam/bosluk/tire/kesme/™©®", () => {
  ok(validateTag("funny shirt"));
  ok(validateTag("mom's day-gift ™"));
  ok(validateTag("a".repeat(20)));
  bad(validateTag("a".repeat(21)), /at most 20 characters/);
  bad(validateTag(""), /cannot be empty/);
  bad(validateTag("fun!"), /only contain letters, digits/);
  bad(validateTag("hello😀"), /only contain letters, digits/);
  bad(validateTag("a/b"), /only contain letters, digits/);
});

test("etiketler: en fazla 13, benzersiz, kirpilir ve kucuk harfe cevrilir", () => {
  ok(validateTags(Array.from({ length: 13 }, (_, i) => `tag ${i}`)));
  bad(validateTags(Array.from({ length: 14 }, (_, i) => `tag ${i}`)), /At most 13 tags/);
  assert.equal(validateTags(["Gift", "gift"]), "Tags must be unique");
  const parsed = tagsSchema.parse(["  Funny Shirt  ", "Gift"]);
  assert.deepEqual(parsed, ["funny shirt", "gift"]);
  assert.equal(tagsSchema.safeParse(["a", "A"]).success, false);
  assert.equal(tagsSchema.safeParse(["bad!"]).success, false);
});

test("malzeme: <=13, <=45, yalnizca harf/rakam/bosluk; '100% cotton' reddedilir ve 'cotton' onerilir", () => {
  ok(validateMaterial("organic cotton"));
  ok(validateMaterial("a".repeat(45)));
  bad(validateMaterial("a".repeat(46)), /at most 45/);
  const e = validateMaterial("100% cotton");
  bad(e, /only contain letters, digits and spaces/);
  assert.match(e as string, /Try "cotton"/);
  bad(validateMaterial("cotton-blend"), /only contain letters/);
  bad(validateMaterials(Array.from({ length: 14 }, (_, i) => `m${i}`)), /At most 13 materials/);
  assert.equal(materialsSchema.safeParse(["100% cotton"]).success, false);
  assert.equal(materialsSchema.safeParse(["cotton", "ink"]).success, true);
});

test("stil: <=2, her biri <=45, harf/rakam/bosluk", () => {
  ok(validateStyles(["Casual", "Vintage"]));
  bad(validateStyles(["a", "b", "c"]), /At most 2 styles/);
  bad(validateStyle("a".repeat(46)), /at most 45/);
  bad(validateStyle("Boho!"), /only contain letters/);
  assert.equal(stylesSchema.safeParse(["x", "y", "z"]).success, false);
});

test("SKU: en fazla 32", () => {
  ok(validateSku("a".repeat(32)));
  bad(validateSku("a".repeat(33)), /at most 32/);
  assert.equal(validateSku(""), "SKU is required");
});

test("fiyat: 0.20 - 50,000", () => {
  ok(validatePriceUsd(0.2));
  ok(validatePriceUsd(50000));
  ok(validatePriceUsd(24.99));
  bad(validatePriceUsd(0.19), /at least \$0\.20/);
  bad(validatePriceUsd(0), /at least \$0\.20/);
  bad(validatePriceUsd(50000.01), /at most \$50,000/);
  bad(validatePriceUsd(Number.NaN), /valid number/);
  bad(validatePriceUsd(null, "Hücre fiyatı"), /Hücre fiyatı must be a valid/);
});

test("adet: 1 - 999 (0 reddedilir)", () => {
  ok(validateQuantity(1));
  ok(validateQuantity(999));
  bad(validateQuantity(0), /1 and 999/);
  bad(validateQuantity(1000), /1 and 999/);
  bad(validateQuantity(2.5), /whole number/);
});

test("varyasyon adi/degeri: <=20, parantez yok, secenek <=70, toplam urun <=400", () => {
  assert.equal(VARIATION_VALUE_MAX, 20);
  ok(validateVariationValue("a".repeat(20)));
  bad(validateVariationValue("a".repeat(21)), /at most 20/);
  bad(validateVariationValue("Large (XL)"), /parentheses/);
  bad(validateVariationValue(" "), /cannot be empty/);
  ok(validateVariationOptions(Array.from({ length: 70 }, (_, i) => `v${i}`)));
  bad(validateVariationOptions(Array.from({ length: 71 }, (_, i) => `v${i}`)), /at most 70 options/);
  ok(validateProductCount(400));
  bad(validateProductCount(401), /at most 400/);
  assert.equal(VARIATION_OPTIONS_MAX, 70);
  assert.equal(MAX_PRODUCTS, 400);
  assert.equal(PROFILE_MAX_PRODUCTS, 400);
});

test("bolum basligi: en fazla 24", () => {
  assert.equal(SECTION_TITLE_MAX, 24);
  ok(validateSectionTitle("a".repeat(24)));
  bad(validateSectionTitle("a".repeat(25)), /at most 24/);
  assert.equal(validateSectionTitle(""), "Section name cannot be empty");
  assert.equal(sectionNameSchema.safeParse("a".repeat(25)).success, false);
  assert.equal(sectionNameSchema.safeParse("Halloween").success, true);
});

test("kisisellestirme: soru metni 1-45, yonerge <=120, harf/rakamla baslar, en fazla bir BUYUK kelime", () => {
  ok(validateQuestionText("Font"));
  ok(validateQuestionText("a".repeat(45)));
  bad(validateQuestionText("a".repeat(46)), /at most 45/);
  bad(validateQuestionText(""), /cannot be empty/);
  bad(validateQuestionText("- Name"), /start with a letter or digit/);
  bad(validateQuestionText("ENTER YOUR NAME"), /ALL CAPS/);
  ok(validateQuestionText("Enter NAME here"));
  ok(validateQuestionText("2 names"));
  ok(validateInstructions(""));
  ok(validateInstructions("a".repeat(120)));
  bad(validateInstructions("a".repeat(121)), /at most 120/);
  bad(validateInstructions("(note) text"), /start with a letter or digit/);
  bad(validateInstructions("Type NAME and DATE"), /ALL CAPS/);
  assert.equal(countShoutingWords("ABC DEF Ghi AB"), 2);
  assert.equal(countShoutingWords("ABCdef"), 1);
});

test("acilir liste: 1-30 secenek, etiket 1-20, benzersiz", () => {
  assert.equal(DROPDOWN_OPTIONS_MAX, 30);
  ok(validateDropdownOptions(["A"]));
  ok(validateDropdownOptions(Array.from({ length: 30 }, (_, i) => `Design ${i + 1}`)));
  bad(validateDropdownOptions(Array.from({ length: 31 }, (_, i) => `D${i}`)), /at most 30/);
  bad(validateDropdownOptions([]), /at least 1/);
  bad(validateDropdownOptions(["a".repeat(21)]), /at most 20/);
  bad(validateDropdownOptions(["A", "a"]), /unique/);
  bad(validateDropdownOptions(["A", ""]), /cannot be empty/);
  ok(validateTextCharLimit(1024));
  bad(validateTextCharLimit(0), /1 and 1024/);
  bad(validateTextCharLimit(1025), /1 and 1024/);
});

test("kisisellestirme semalari: soru, ayar, 5 soru / 1 yukleme", () => {
  const q = { type: "text_input", text: "Name", instructions: "", required: false, maxChars: 30, maxFiles: null, options: [] };
  assert.equal(personalizationQuestionSchema.safeParse(q).success, true);
  assert.equal(personalizationQuestionSchema.safeParse({ ...q, text: "a".repeat(46) }).success, false);
  assert.equal(personalizationQuestionSchema.safeParse({ ...q, text: "!Name" }).success, false);
  assert.equal(personalizationQuestionSchema.safeParse({ ...q, instructions: "FIRST SECOND" }).success, false);
  assert.equal(personalizationQuestionSchema.safeParse({ ...q, maxChars: 2000 }).success, false);
  const dd = { type: "dropdown", text: "Font", instructions: "", required: true, maxChars: null, maxFiles: null, options: ["A"] };
  assert.equal(personalizationQuestionSchema.safeParse(dd).success, true);
  assert.equal(personalizationQuestionSchema.safeParse({ ...dd, options: Array.from({ length: 31 }, (_, i) => `o${i}`) }).success, false);
  assert.equal(personalizationQuestionSchema.safeParse({ ...dd, options: ["x".repeat(21)] }).success, false);
  const up = { type: "unlabeled_upload", text: "Photo", instructions: "", required: false, maxChars: null, maxFiles: 1, options: [] };
  assert.equal(
    personalizationConfigSchema.safeParse({ enabled: true, required: false, instructions: "", charLimit: 256, questions: [up, up] }).success,
    false,
  );
  assert.equal(
    personalizationConfigSchema.safeParse({ enabled: true, required: false, instructions: "", charLimit: 256, questions: [q, dd, up] }).success,
    true,
  );
  assert.equal(
    personalizationConfigSchema.safeParse({ enabled: true, required: false, instructions: "!bad", charLimit: 256, questions: [] }).success,
    false,
  );
  assert.equal(
    personalizationConfigSchema.safeParse({ enabled: true, required: false, instructions: "", charLimit: 1025, questions: [] }).success,
    false,
  );
});

test("kayitli kisisellestirme kurala uymasa da okunur (sessizce silinmez)", () => {
  const json = JSON.stringify({
    enabled: true,
    required: false,
    instructions: "ALL CAPS HERE",
    charLimit: 256,
    questions: [{ type: "text_input", text: "!!!", instructions: "", required: false, maxChars: 10, maxFiles: null, options: [] }],
  });
  const cfg = parsePersonalizationConfig(json);
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.instructions, "ALL CAPS HERE");
  assert.equal(cfg.questions.length, 1);
  assert.equal(personalizationConfigSchema.safeParse(cfg).success, false);
});

test("SKU basina en fazla 30 tasarim", () => {
  assert.equal(MAX_DESIGNS_PER_SKU, 30);
  assert.equal(UPLOAD_MAX, 30);
  const file = (n: number) => ({ clientKey: `f${n}`, name: "a.png", role: "front" as const, ext: "png" as const, mimeType: "image/png" as const, size: 10 });
  const design = (n: number) => ({ clientKey: `d${n}`, inkTone: "any" as const, files: [file(n)] });
  const make = (count: number) => ({
    origin: "http://localhost:3000",
    skus: [{ clientKey: "s", sectionId: "sec", designs: Array.from({ length: count }, (_, i) => design(i)) }],
  });
  assert.equal(prepareUploadSchema.safeParse(make(30)).success, true);
  const r = prepareUploadSchema.safeParse(make(31));
  assert.equal(r.success, false);
  assert.match(JSON.stringify(r.error?.issues), /Up to 30 designs/);
});

test("gorsel ve video: 20 gorsel, alt metin 250, mp4/mov 5-15 sn, <=100 MB", () => {
  assert.equal(IMAGES_MAX, 20);
  assert.equal(MAX_LISTING_IMAGES, 20);
  assert.equal(ALT_TEXT_MAX, 250);
  ok(validateAltText("a".repeat(250)));
  bad(validateAltText("a".repeat(251)), /at most 250/);
  assert.deepEqual([...VIDEO_MIME_TYPES], ["video/mp4", "video/quicktime"]);
  ok(validateVideo({ mimeType: "video/mp4", size: 1000, durationSec: 5 }));
  ok(validateVideo({ mimeType: "video/quicktime", size: 100 * 1024 * 1024, durationSec: 15 }));
  bad(validateVideo({ mimeType: "video/webm", size: 1000, durationSec: 10 }), /MP4 or MOV/);
  bad(validateVideo({ mimeType: "video/mp4", size: 100 * 1024 * 1024 + 1, durationSec: 10 }), /100 MB/);
  bad(validateVideo({ mimeType: "video/mp4", size: 1000, durationSec: 4.9 }), /5 and 15 seconds/);
  bad(validateVideo({ mimeType: "video/mp4", size: 1000, durationSec: 15.1 }), /5 and 15 seconds/);
  const base = { profileId: "p", origin: "http://localhost:3000", name: "v", size: 10 };
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "video", mimeType: "video/webm", durationSec: 10 }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "video", mimeType: "video/quicktime", durationSec: 10 }).success, true);
  assert.equal(MOCKUP_OUTPUT_MAX_SIDE, 3000);
  assert.equal(OUTPUT_MAX_SIDE, 3000);
});

test("kategori ozelligi degeri: parantez yok", () => {
  ok(validateAttributeValue("Birthday"));
  bad(validateAttributeValue("Black (Matte)"), /parentheses/);
});

test("when_made: Etsy'nin guncel listesi, eski degerler yok, Turkce etiketler", () => {
  assert.deepEqual([...WHEN_MADE], [
    "made_to_order", "2020_2026", "2010_2019", "2007_2009", "before_2007", "2000_2006", "1990s", "1980s", "1970s",
    "1960s", "1950s", "1940s", "1930s", "1920s", "1910s", "1900s", "1800s", "1700s", "before_1700",
  ]);
  assert.equal((WHEN_MADE as readonly string[]).includes("2000_2009"), false);
  assert.equal((WHEN_MADE as readonly string[]).includes("before_2000"), false);
  assert.equal(whenMadeLabel("before_2007"), "Before 2007");
  assert.equal(whenMadeLabel("2000_2006"), "2000–2006");
  assert.equal(whenMadeLabel("2007_2009"), "2007–2009");
  assert.equal(whenMadeLabel("made_to_order"), "Made to order");
});

// --- Semalar -----------------------------------------------------------------------------------

const baseListing = { title: "Retro Tee", description: "d", price: 24.99, quantity: 5 };

test("ilan semasi: baslik, fiyat, adet, sku, varyasyon, gorsel", () => {
  assert.equal(listingInputSchema.safeParse(baseListing).success, true);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, title: "x 😀" }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, price: 0.1 }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, price: 50001 }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, quantity: 0 }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, quantity: 1000 }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, sku: "x".repeat(33) }).success, false);
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, variations: [{ propertyName: "Size", value: "M" }] }).success,
    true,
  );
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, variations: [{ propertyName: "Size", value: "M (Wide)" }] }).success,
    false,
  );
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, variations: [{ propertyName: "Size", value: "x".repeat(21) }] }).success,
    false,
  );
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, variations: [{ propertyName: "Size", value: "M", price: 0.19 }] }).success,
    false,
  );
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, variations: [{ propertyName: "Size", value: "M", quantity: 0 }] }).success,
    false,
  );
  const many = Array.from({ length: 71 }, (_, i) => ({ propertyName: "Size", value: `v${i}` }));
  assert.equal(listingInputSchema.safeParse({ ...baseListing, variations: many }).success, false);
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, images: Array.from({ length: 21 }, (_, i) => ({ url: `https://x.test/${i}.jpg` })) }).success,
    false,
  );
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, images: [{ url: "https://x.test/a.jpg", altText: "a".repeat(251) }] }).success,
    false,
  );
  assert.equal(
    listingInputSchema.safeParse({ ...baseListing, attributes: [{ propertyId: 1, name: "Color", valueIds: [2], values: ["Black (Matte)"], scaleId: null }] }).success,
    false,
  );
  assert.equal(listingInputSchema.safeParse({ ...baseListing, whenMade: "2000_2009" }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, whenMade: "2000_2006" }).success, true);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, priceMatrix: [{ keys: ["S", "Red"], priceCents: 19 }] }).success, false);
  assert.equal(listingInputSchema.safeParse({ ...baseListing, priceMatrix: [{ keys: ["S", "Red"], priceCents: 20 }] }).success, true);
});

const baseProfile = { name: "P", description: "d", price: 24.99 };

test("profil semasi: fiyat, adet, beden/renk, malzeme, stil, etiket", () => {
  assert.equal(profileInputSchema.safeParse(baseProfile).success, true);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, price: 0.19 }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, quantity: 0 }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, sizes: [{ value: "XL (Tall)" }] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, sizes: [{ value: "S", price: 0.1 }] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, colors: [{ value: "Navy Blue (Dark)", shade: "dark" }] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, colors: [{ value: "x".repeat(21), shade: "dark" }] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, sizeName: "x".repeat(21) }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, colorName: "Color (main)" }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, cells: [{ size: "S", color: "R", price: 50001 }] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, materials: ["100% cotton"] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, styles: ["a", "b", "c"] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, tags: ["bad!"] }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, whenMade: "before_2000" }).success, false);
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, whenMade: "before_2007" }).success, true);
});

test("profil semasi: beden x renk en fazla 400 urun", () => {
  const sizes = Array.from({ length: 30 }, (_, i) => ({ value: `S${i}` }));
  const colors = (n: number) => Array.from({ length: n }, (_, i) => ({ value: `C${i}`, shade: "light" as const }));
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, sizes, colors: colors(13) }).success, true); // 390
  assert.equal(profileInputSchema.safeParse({ ...baseProfile, sizes, colors: colors(14) }).success, false); // 420
});

test("profil ice aktarma satiri ayni kurallari uygular", () => {
  const row = { ...emptyProfileRow(), name: "P", description: "d", price: "24.99", materials: "100% cotton" };
  const r = parseProfileRow(row);
  assert.equal(r.ok, false);
  const good = parseProfileRow({ ...emptyProfileRow(), name: "P", description: "d", price: "24.99", sizes: "S, M", light_colors: "White" });
  assert.equal(good.ok, true);
  const longSize = parseProfileRow({ ...emptyProfileRow(), name: "P", description: "d", price: "24.99", sizes: "x".repeat(21) });
  assert.equal(longSize.ok, false);
  const oldWhen = parseProfileRow({ ...emptyProfileRow(), name: "P", description: "d", price: "24.99", when_made: "before_2000" });
  assert.equal(oldWhen.ok, false);
});

// --- Toplu duzenleme izgarasi ---------------------------------------------------------------------------

function row(over: Partial<BulkRow>): BulkRow {
  return { ...emptyRow(), sku: "S1", title: "Retro Tee", description: "d", price: "24.99", quantity: "5", ...over };
}
const errs = (r: BulkRow) => validateRow(r, [r]);

test("toplu duzenleme: gecerli satir hatasiz", () => {
  assert.deepEqual(errs(row({})), {});
});

test("toplu duzenleme: baslik/sku/fiyat/adet/etiket/malzeme/varyasyon", () => {
  assert.match(errs(row({ title: "Hi 😀" })).title ?? "", /unsupported character/);
  assert.match(errs(row({ title: "a".repeat(141) })).title ?? "", /140/);
  assert.match(errs(row({ title: "A & B & C" })).title ?? "", /at most once/);
  assert.match(errs(row({ sku: "x".repeat(33) })).sku ?? "", /32/);
  assert.match(errs(row({ price: "0.19" })).price ?? "", /\$0\.20/);
  assert.match(errs(row({ price: "50000.5" })).price ?? "", /50,000/);
  assert.equal(errs(row({ price: "0.20" })).price, undefined);
  assert.match(errs(row({ quantity: "0" })).quantity ?? "", /1 and 999/);
  assert.equal(errs(row({ quantity: "999" })).quantity, undefined);
  assert.match(errs(row({ tags: "good, bad!" })).tags ?? "", /only contain letters/);
  assert.match(errs(row({ tags: Array.from({ length: 14 }, (_, i) => `t${i}`).join(", ") })).tags ?? "", /13/);
  assert.match(errs(row({ materials: "100% cotton" })).materials ?? "", /Try "cotton"/);
  assert.match(errs(row({ variation_1_name: "Size", variation_1_values: "S, M (L)" })).variation_1_values ?? "", /parentheses/);
  assert.match(errs(row({ variation_1_name: "Size", variation_1_values: "x".repeat(21) })).variation_1_values ?? "", /20/);
  assert.match(errs(row({ variation_1_name: "x".repeat(21), variation_1_values: "S" })).variation_1_name ?? "", /20/);
  assert.match(errs(row({ variation_2_name: "Color", variation_2_values: "Red (1)" })).variation_2_values ?? "", /parentheses/);
  assert.match(errs(row({ variation_1_name: "Size", variation_1_values: "S, M", variation_1_prices: "0.1, 5" })).variation_1_prices ?? "", /\$0\.20/);
  assert.match(errs(row({ when_made: "2000_2009" })).when_made ?? "", /Invalid value/);
  assert.equal(errs(row({ when_made: "2000_2006" })).when_made, undefined);
});

test("toplu duzenleme: secenek <=70 ve toplam urun <=400", () => {
  const v70 = Array.from({ length: 70 }, (_, i) => `v${i}`).join(", ");
  const v71 = Array.from({ length: 71 }, (_, i) => `v${i}`).join(", ");
  assert.equal(errs(row({ variation_1_name: "Size", variation_1_values: v70 })).variation_1_values, undefined);
  assert.match(errs(row({ variation_1_name: "Size", variation_1_values: v71 })).variation_1_values ?? "", /70/);
  const v30 = Array.from({ length: 30 }, (_, i) => `s${i}`).join(", ");
  const c14 = Array.from({ length: 14 }, (_, i) => `c${i}`).join(", ");
  const c13 = Array.from({ length: 13 }, (_, i) => `c${i}`).join(", ");
  assert.equal(errs(row({ variation_1_name: "Size", variation_1_values: v30, variation_2_name: "Color", variation_2_values: c13 })).variation_1_values, undefined);
  assert.match(
    errs(row({ variation_1_name: "Size", variation_1_values: v30, variation_2_name: "Color", variation_2_values: c14 })).variation_1_values ?? "",
    /400/,
  );
});

test("toplu duzenleme satiri -> ilan girdisi ayni semadan gecer", () => {
  assert.equal(listingInputSchema.safeParse(rowToListingInput(row({}))).success, true);
  assert.equal(listingInputSchema.safeParse(rowToListingInput(row({ quantity: "0" }))).success, false);
});
