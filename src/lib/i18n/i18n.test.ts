import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEFAULT_LOCALE, LOCALES, toLocale } from "./config";
import { tr } from "./dictionaries/tr";
import { en } from "./dictionaries/en";
import { de } from "./dictionaries/de";
import { createT, interpolate } from "./translate";
import { getDictionary } from "./dictionaries";

function leafKeys(node: unknown, prefix = ""): string[] {
  if (typeof node === "string") return [prefix];
  if (node && typeof node === "object") {
    return Object.entries(node).flatMap(([k, v]) => leafKeys(v, prefix ? `${prefix}.${k}` : k));
  }
  throw new Error(`Beklenmeyen deger: ${prefix}`);
}

function placeholders(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe("i18n", () => {
  test("interpolate yer tutuculari doldurur, bilinmeyeni korur", () => {
    assert.equal(interpolate("Merhaba {name}", { name: "Ali" }), "Merhaba Ali");
    assert.equal(interpolate("{n} / {total}", { n: 2, total: 5 }), "2 / 5");
    assert.equal(interpolate("Merhaba {name}", {}), "Merhaba {name}");
    assert.equal(interpolate("Düz metin"), "Düz metin");
  });

  test("en ve de, tr ile birebir ayni anahtar kumesine sahip", () => {
    const base = leafKeys(tr).sort();
    assert.deepEqual(leafKeys(en).sort(), base);
    assert.deepEqual(leafKeys(de).sort(), base);
  });

  test("ceviriler bos degil ve ayni yer tutuculari kullanir", () => {
    const trMap = new Map(leafKeys(tr).map((k) => [k, createT(tr as never)(k as never)]));
    for (const [name, dict] of [["en", en], ["de", de]] as const) {
      const t = createT(dict);
      for (const [key, source] of trMap) {
        const value = t(key as never);
        assert.ok(value.trim().length > 0, `${name}:${key} bos`);
        assert.deepEqual(placeholders(value), placeholders(source), `${name}:${key} yer tutucular farkli`);
      }
    }
  });

  test("createT noktali yolu cozer, eksik anahtarda anahtari dondurur", () => {
    const t = createT(en);
    assert.equal(t("nav.items.home"), "Home");
    assert.equal(createT(de)("nav.items.listings"), "Inserate");
    assert.equal(t("yok.boyle.anahtar" as never), "yok.boyle.anahtar");
  });

  test("toLocale gecersiz degeri varsayilana cevirir", () => {
    assert.equal(DEFAULT_LOCALE, "tr");
    assert.deepEqual([...LOCALES], ["tr", "en", "de"]);
    assert.equal(toLocale("de"), "de");
    assert.equal(toLocale("fr"), "tr");
    assert.equal(toLocale(undefined), "tr");
    assert.equal(getDictionary("en"), en);
  });
});
