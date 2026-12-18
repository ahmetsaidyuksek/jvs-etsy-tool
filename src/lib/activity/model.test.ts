// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/activity/model.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  buildWhere,
  categoryOf,
  dayKey,
  dayLabel,
  entityHref,
  formatDetails,
  groupByDay,
  normalizeFilter,
  parseDetails,
  retentionCutoff,
  sanitizeDetails,
  serializeDetails,
} from "./model";

describe("kategori", () => {
  test("action onekinden kategori bulunur", () => {
    assert.equal(categoryOf("trash.delete")?.id, "delete");
    assert.equal(categoryOf("etsy.push")?.id, "etsy");
    assert.equal(categoryOf("settings.drive_root")?.id, "settings");
    assert.equal(categoryOf("bilinmeyen.x"), null);
  });
});

describe("detay temizleme", () => {
  test("gizli anahtarlar atilir", () => {
    const out = sanitizeDetails({ count: 3, accessToken: "abc", refresh_token: "x", Authorization: "Bearer y", clientSecret: "z", password: "p", note: "ok" });
    assert.deepEqual(out, { count: 3, note: "ok" });
  });
  test("uzun metin kirpilir, diziler birlestirilir, nesneler atilir", () => {
    const out = sanitizeDetails({ long: "a".repeat(500), list: ["x", "y", 3], nested: { a: 1 }, nul: null });
    assert.equal((out.long as string).length, 301);
    assert.equal(out.list, "x, y, 3");
    assert.equal("nested" in out, false);
    assert.equal(out.nul, null);
  });
  test("en fazla 20 anahtar; gecersiz girdi bos nesne", () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, i]));
    assert.equal(Object.keys(sanitizeDetails(many)).length, 20);
    assert.deepEqual(sanitizeDetails(null), {});
    assert.deepEqual(sanitizeDetails([1, 2]), {});
    assert.deepEqual(sanitizeDetails("x"), {});
  });
  test("serialize/parse gidis-donus; bozuk JSON bos", () => {
    assert.deepEqual(parseDetails(serializeDetails({ count: 2, token: "t" })), { count: 2 });
    assert.deepEqual(parseDetails("{bozuk"), {});
    assert.deepEqual(parseDetails(null), {});
  });
  test("formatDetails: etiketler Turkce, bos degerler atilir, boolean Yes/Hayir", () => {
    const rows = formatDetails({ succeeded: 4, failed: 0, error: null, withMedia: true, empty: "" });
    assert.deepEqual(
      rows.map((r) => [r.label, r.value]),
      [
        ["Succeeded", "4"],
        ["Failed", "0"],
        ["With media", "Yes"],
      ],
    );
  });
});

describe("filtre", () => {
  test("normalizeFilter: gecersiz kategori/sayfa guvenli varsayilana doner", () => {
    assert.deepEqual(normalizeFilter({ category: "xyz", q: "  merhaba ", page: "-3" }), { category: null, q: "merhaba", page: 1 });
    assert.deepEqual(normalizeFilter({ category: "etsy", page: "4" }), { category: "etsy", q: "", page: 4 });
    assert.equal(normalizeFilter({ q: "a".repeat(500) }).q.length, 100);
    assert.equal(normalizeFilter({ page: ["2", "3"] }).page, 2);
  });
  test("buildWhere: kategori onekleri ve metin", () => {
    assert.deepEqual(buildWhere({}), { AND: [] });
    const w = buildWhere({ category: "delete", q: "HAL" }) as { AND: Record<string, unknown>[] };
    assert.deepEqual(w.AND[0], { OR: [{ action: { startsWith: "trash." } }] });
    assert.ok(JSON.stringify(w.AND[1]).includes('"label":{"contains":"HAL"}'));
  });
});

describe("bellek suresi", () => {
  test("cutoff tam 90 gun oncesi", () => {
    const now = new Date("2026-11-19T12:00:00Z");
    assert.equal(retentionCutoff(now).toISOString(), "2026-08-21T12:00:00.000Z");
    assert.equal(retentionCutoff(now, 1).toISOString(), "2026-11-18T12:00:00.000Z");
  });
});

describe("gun gruplama (Europe/Istanbul)", () => {
  test("UTC gece yarisi oncesi Istanbul'da ertesi gune duser", () => {
    assert.equal(dayKey(new Date("2026-11-19T21:30:00Z")), "2026-11-20");
    assert.equal(dayKey(new Date("2026-11-19T20:30:00Z")), "2026-11-19");
  });
  test("groupByDay: ardisik satirlar gunlere ayrilir", () => {
    const rows = [
      { createdAt: new Date("2026-11-19T20:00:00Z"), n: 1 },
      { createdAt: new Date("2026-11-19T10:00:00Z"), n: 2 },
      { createdAt: new Date("2026-11-18T10:00:00Z"), n: 3 },
    ];
    const g = groupByDay(rows);
    assert.deepEqual(
      g.map((x) => [x.day, x.rows.length]),
      [
        ["2026-11-19", 2],
        ["2026-11-18", 1],
      ],
    );
  });
  test("dayLabel: Bugun/Dun/uzun tarih", () => {
    const now = new Date("2026-11-19T12:00:00Z");
    assert.equal(dayLabel("2026-11-19", now), "Today");
    assert.equal(dayLabel("2026-11-18", now), "Yesterday");
    assert.match(dayLabel("2026-11-10", now), /November 10, 2026/);
  });
});

describe("varlik baglantisi", () => {
  test("sayfa adresleri", () => {
    assert.equal(entityHref("section", "s1"), "/bolumler/s1");
    assert.equal(entityHref("listing", "l1"), "/listings/l1");
    assert.equal(entityHref("profile", "p1"), "/profiles/p1");
    assert.equal(entityHref("sku", "k1", { sectionId: "s1" }), "/bolumler/s1/sku/k1");
    assert.equal(entityHref("sku", "k1"), null);
    assert.equal(entityHref("trash", "t1"), null);
    assert.equal(entityHref("listing", null), null);
  });
});
