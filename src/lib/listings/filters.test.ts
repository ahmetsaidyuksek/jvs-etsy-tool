import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildListingsHref, filtersScope, hasActiveFilters, parseListingsQuery, syncStatusesFor } from "./filters";

describe("Ilanlar sorgusu", () => {
  test("bos sorgu varsayilanlari verir", () => {
    const q = parseListingsQuery({});
    assert.equal(q.view, "list");
    assert.equal(q.page, 1);
    assert.equal(q.q, "");
    assert.equal(q.import, false);
    assert.equal(hasActiveFilters(q), false);
  });

  test("gelen kutusu baglantilari calisir", () => {
    const q = parseListingsQuery({ origin: "app", sync: "error" });
    assert.equal(q.origin, "app");
    assert.equal(q.sync, "error");
    assert.deepEqual(syncStatusesFor(q.sync), ["error"]);
    assert.equal(parseListingsQuery({ origin: "app", ready: "errors" }).ready, "errors");
    assert.equal(parseListingsQuery({ origin: "app", sync: "local" }).sync, "local");
    assert.equal(parseListingsQuery({ origin: "app", sync: "dirty" }).sync, "dirty");
  });

  test("eski /bulk?filter= degerleri sync filtresine donusur", () => {
    assert.equal(parseListingsQuery({ filter: "unsynced" }).sync, "unsynced");
    assert.deepEqual(syncStatusesFor("unsynced"), ["local", "dirty", "error"]);
    assert.equal(parseListingsQuery({ filter: "error" }).sync, "error");
    assert.equal(parseListingsQuery({ filter: "all" }).sync, undefined);
    // acik sync parametresi eski filtreden once gelir
    assert.equal(parseListingsQuery({ filter: "unsynced", sync: "synced" }).sync, "synced");
  });

  test("gecersiz degerler yok sayilir", () => {
    const q = parseListingsQuery({ state: "bogus", sync: "x", origin: "y", ads: "z", ready: "q", section: "a b", profile: "../x", page: "-2", view: "grid" });
    assert.equal(q.state, undefined);
    assert.equal(q.sync, undefined);
    assert.equal(q.origin, undefined);
    assert.equal(q.ads, undefined);
    assert.equal(q.ready, undefined);
    assert.equal(q.section, undefined);
    assert.equal(q.profile, undefined);
    assert.equal(q.page, 1);
    assert.equal(q.view, "list");
  });

  test("bolum, profil, gorunum ve import okunur", () => {
    const q = parseListingsQuery({ section: "sec_1", profile: "prof-2", view: "table", import: "1", missing: "1", ads: "on", q: "  mug " });
    assert.equal(q.section, "sec_1");
    assert.equal(q.profile, "prof-2");
    assert.equal(q.view, "table");
    assert.equal(q.import, true);
    assert.equal(q.missing, true);
    assert.equal(q.ads, "on");
    assert.equal(q.q, "mug");
  });

  test("baglanti uretimi varsayilanlari yazmaz ve gorunumu korur", () => {
    assert.equal(buildListingsHref({}), "/listings");
    assert.equal(buildListingsHref({}, { view: "table" }), "/listings?view=table");
    assert.equal(buildListingsHref({ origin: "app", sync: "error" }), "/listings?sync=error&origin=app");
    const href = buildListingsHref({ q: "x", sync: "unsynced", section: "s1" }, { view: "table", page: 3 });
    const back = parseListingsQuery(Object.fromEntries(new URL(`http://x${href}`).searchParams));
    assert.equal(back.q, "x");
    assert.equal(back.sync, "unsynced");
    assert.equal(back.section, "s1");
    assert.equal(back.view, "table");
    assert.equal(back.page, 3);
  });

  test("secim kapsami gorunum ve sayfadan bagimsizdir", () => {
    const a = parseListingsQuery({ origin: "app", view: "table", page: "2" });
    const b = parseListingsQuery({ origin: "app" });
    assert.equal(filtersScope(a), filtersScope(b));
    assert.notEqual(filtersScope(a), filtersScope(parseListingsQuery({ origin: "imported" })));
  });

  test("ids filtresi (Yeni urun sihirbazi baglantisi) temizlenir, URL'e yazilir", () => {
    const q = parseListingsQuery({ ids: "a1,b2,../x,a1" });
    assert.deepEqual(q.ids, ["a1", "b2"]);
    assert.equal(hasActiveFilters(q), true);
    assert.equal(buildListingsHref({ ids: ["a1", "b2"] }), "/listings?ids=a1%2Cb2");
    assert.equal(parseListingsQuery({}).ids, undefined);
  });
});
