import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ETSY_TRANSLATION_LANGUAGES, isEtsySupportedLanguage, supportedTargets } from "./languages";
import { resolveTranslationFromProfile, validateTranslation } from "./resolve";

const listing = { title: "Sunset Tee", price: 2999, variations: [], priceMatrix: [] };
const extra = { skuCode: "HAL-0005", sectionName: "Halloween", designCount: 3 };

describe("çeviri dilleri", () => {
  test("Etsy de'yi destekler, tr'yi desteklemez", () => {
    assert.equal(isEtsySupportedLanguage("de"), true);
    assert.equal(isEtsySupportedLanguage("tr"), false);
    assert.deepEqual(supportedTargets(), ["de"]);
    assert.ok(!(ETSY_TRANSLATION_LANGUAGES as readonly string[]).includes("tr"));
  });
});

describe("profil şablonundan çeviri çözümü", () => {
  test("başlık ve açıklama şablon kodlarıyla çözülür; {title} çeviri başlığını verir", () => {
    const r = resolveTranslationFromProfile(
      { language: "de", title: "Sonnenuntergang Shirt {sku}", description: "Design {sku} in {section}: {title} ({designs} Motive)", tags: ["Geschenk", "geschenk", " T-Shirt "] },
      listing,
      "Sunset Tee",
      extra,
    );
    assert.equal(r.title, "Sonnenuntergang Shirt HAL-0005");
    assert.equal(r.description, "Design HAL-0005 in Halloween: Sonnenuntergang Shirt HAL-0005 (3 Motive)");
    assert.deepEqual(r.tags, ["Geschenk", "T-Shirt"]);
    assert.equal(r.titleFromMain, false);
  });

  test("başlık şablonu boşsa çözülmüş ana başlık kullanılır", () => {
    const r = resolveTranslationFromProfile({ language: "de", title: null, description: "Hallo {title}", tags: [] }, listing, "Main Title HAL-0005", extra);
    assert.equal(r.title, "Main Title HAL-0005");
    assert.equal(r.titleFromMain, true);
    assert.equal(r.description, "Hallo Main Title HAL-0005");
  });

  test("bilinmeyen kod uyarı verir; etiketler 13'e kırpılır", () => {
    const tags = Array.from({ length: 20 }, (_, i) => `tag${i}`);
    const r = resolveTranslationFromProfile({ language: "de", title: null, description: "x {nope}", tags }, listing, "T", extra);
    assert.equal(r.warnings.length, 1);
    assert.equal(r.tags.length, 13);
  });
});

describe("çeviri doğrulama", () => {
  test("başlık/açıklama zorunlu, 140 karakter ve etiket sınırları", () => {
    assert.deepEqual(validateTranslation({ title: "Titel", description: "Beschreibung", tags: ["a"] }), []);
    assert.ok(validateTranslation({ title: "", description: "x", tags: [] }).length > 0);
    assert.ok(validateTranslation({ title: "t", description: "", tags: [] }).length > 0);
    assert.ok(validateTranslation({ title: "x".repeat(141), description: "d", tags: [] }).length > 0);
    assert.ok(validateTranslation({ title: "t", description: "d", tags: ["a".repeat(21)] }).length > 0);
  });
});
