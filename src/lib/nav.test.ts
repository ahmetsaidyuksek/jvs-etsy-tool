// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/nav.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { NAV_GROUPS, isNavActive } from "./nav";

test("Sezon takvimi: Katalog'ta Bolumler'den hemen sonra; takvim acikken Bolumler vurgulanmaz", () => {
  const catalog = NAV_GROUPS.find((g) => g.id === "catalog")!;
  const hrefs = catalog.items.map((i) => i.href);
  assert.equal(hrefs[hrefs.indexOf("/bolumler") + 1], "/bolumler/takvim");
  assert.equal(isNavActive("/bolumler/takvim", "/bolumler/takvim"), true);
  assert.equal(isNavActive("/bolumler/takvim", "/bolumler"), false);
  assert.equal(isNavActive("/bolumler/abc", "/bolumler"), true);
});

test("Satislar menu grubu kaldirildi; ana sayfa yalniz kendinde aktif", () => {
  assert.equal(NAV_GROUPS.some((g) => (g.id as string) === "sales"), false);
  assert.equal(NAV_GROUPS.flatMap((g) => g.items).some((i) => i.href.startsWith("/satislar")), false);
  assert.equal(isNavActive("/", "/"), true);
  assert.equal(isNavActive("/listings", "/"), false);
});

test("Marka kataloğu: Katalog'ta Profiller'den hemen sonra", () => {
  const hrefs = NAV_GROUPS.find((g) => g.id === "catalog")!.items.map((i) => i.href);
  assert.equal(hrefs[hrefs.indexOf("/profiles") + 1], "/katalog/markalar");
  assert.equal(isNavActive("/katalog/markalar", "/katalog/markalar"), true);
});

test("Arka plan temizle: Katalog'ta Mockup üret'ten hemen sonra", () => {
  const hrefs = NAV_GROUPS.find((g) => g.id === "catalog")!.items.map((i) => i.href);
  assert.equal(hrefs[hrefs.indexOf("/mockup") + 1], "/katalog/arka-plan");
  assert.equal(isNavActive("/katalog/arka-plan", "/katalog/arka-plan"), true);
});
