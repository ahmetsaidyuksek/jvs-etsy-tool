// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/nav.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { NAV_GROUPS, activeNavKeys, isNavActive } from "./nav";

const hrefsOf = (id: string) => NAV_GROUPS.find((g) => g.id === id)!.items.map((i) => i.href);

test("sade menu: grup -> sayfa (alt baslik yok)", () => {
  assert.deepEqual(NAV_GROUPS.map((g) => g.id), ["main", "list", "designs", "product", "niche", "studio", "system"]);
  assert.deepEqual(hrefsOf("list"), ["/yeni-urun", "/listings", "/satislar"]);
  assert.ok(hrefsOf("designs").includes("/tasarim-yukle"));
  assert.deepEqual(hrefsOf("niche"), ["/bolumler/takvim", "/nisler", "/fikirler"]);
  assert.ok(NAV_GROUPS.every((g) => !g.sections));
  assert.ok(!NAV_GROUPS.flatMap((g) => g.items).some((i) => i.href === "/mockup" || i.href === "/studyo/fiyatlar" || i.href === "/studyo/prompt"));
});

test("en belirgin eslesme aktif: takvim acikken Bolumler, kirp acikken Katalog vurgulanmaz", () => {
  assert.equal(isNavActive("/bolumler/takvim", "/bolumler/takvim"), true);
  assert.equal(isNavActive("/bolumler/takvim", "/bolumler"), false);
  assert.equal(isNavActive("/bolumler/abc", "/bolumler"), true);
  assert.equal(isNavActive("/katalog/kirp", "/katalog"), false);
  assert.equal(isNavActive("/", "/"), true);
  assert.equal(isNavActive("/listings", "/"), false);
});

test("aktif sayfanin grubu", () => {
  assert.deepEqual(activeNavKeys("/studyo/setler"), ["studio"]);
  assert.deepEqual(activeNavKeys("/katalog/kirp"), ["designs"]);
  assert.deepEqual(activeNavKeys("/settings"), ["system"]);
  assert.deepEqual(activeNavKeys("/"), ["main"]);
});
