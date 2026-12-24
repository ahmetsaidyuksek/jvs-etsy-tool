// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/nav.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { NAV_GROUPS, NAV_ITEMS, isNavActive } from "./nav";

const hrefsOf = (id: string) => NAV_GROUPS.find((g) => g.id === id)!.items.map((i) => i.href);

test("sade menu: grup -> sayfa (alt baslik yok)", () => {
  assert.deepEqual(NAV_GROUPS.map((g) => g.id), ["main", "list", "designs", "product", "niche", "studio", "system"]);
  assert.deepEqual(hrefsOf("list"), ["/listings", "/sales"]);
  assert.ok(hrefsOf("designs").includes("/upload-designs"));
  assert.equal(hrefsOf("designs")[0], "/designs");
  assert.equal(NAV_ITEMS.filter((item) => item.href === "/designs").length, 1);
  assert.equal(isNavActive("/designs/example", "/designs"), true);
  assert.equal(isNavActive("/designs/example", "/new-product"), false);
  assert.deepEqual(hrefsOf("niche"), ["/sections/calendar", "/niches", "/ideas"]);
  assert.equal(NAV_GROUPS.find((g) => g.id === "list")?.titleKey, undefined);
  assert.ok(!NAV_GROUPS.flatMap((g) => g.items).some((i) => i.href === "/mockup" || i.href === "/studyo/fiyatlar" || i.href === "/studyo/prompt"));
});

test("en belirgin eslesme aktif: takvim acikken Bolumler, kirp acikken Katalog vurgulanmaz", () => {
  assert.equal(isNavActive("/sections/calendar", "/sections/calendar"), true);
  assert.equal(isNavActive("/sections/calendar", "/sections"), false);
  assert.equal(isNavActive("/sections/abc", "/sections"), true);
  assert.equal(isNavActive("/catalog/trim", "/catalog"), false);
  assert.equal(isNavActive("/", "/"), true);
  assert.equal(isNavActive("/listings", "/"), false);
});

test("Dashboard is the first sidebar link and appears once in search", () => {
  assert.deepEqual(hrefsOf("main"), ["/"]);
  assert.equal(NAV_GROUPS[0].items[0].label, "Dashboard");
  assert.equal(NAV_ITEMS.filter((item) => item.href === "/").length, 1);
});
