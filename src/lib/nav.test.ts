// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/nav.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { NAV_GROUPS, activeNavKeys, isNavActive } from "./nav";

const hrefsOf = (id: string) => NAV_GROUPS.find((g) => g.id === id)!.items.map((i) => i.href);

test("gruplar: Liste (Liste uret, Ilanlar), Listeleme, Nis ve tasarim, Sistem", () => {
  assert.deepEqual(NAV_GROUPS.map((g) => g.id), ["main", "list", "listing", "studio", "system"]);
  assert.deepEqual(hrefsOf("list"), ["/yeni-urun", "/listings", "/satislar"]);
  assert.ok(hrefsOf("listing").includes("/tasarim-yukle"));
  assert.ok(!NAV_GROUPS.flatMap((g) => g.items).some((i) => i.href === "/mockup"));
  assert.deepEqual(hrefsOf("studio").slice(0, 2), ["/bolumler/takvim", "/nisler"]);
});

test("en belirgin eslesme aktif: takvim acikken Bolumler, kirp acikken Katalog vurgulanmaz", () => {
  assert.equal(isNavActive("/bolumler/takvim", "/bolumler/takvim"), true);
  assert.equal(isNavActive("/bolumler/takvim", "/bolumler"), false);
  assert.equal(isNavActive("/bolumler/abc", "/bolumler"), true);
  assert.equal(isNavActive("/katalog/kirp", "/katalog"), false);
  assert.equal(isNavActive("/", "/"), true);
  assert.equal(isNavActive("/listings", "/"), false);
});

test("alt basliklar: Listeleme 2, Nis ve tasarim 3; API fiyatlari yok; aktif sayfanin grubu ve alt basligi", () => {
  const ids = (id: string) => NAV_GROUPS.find((g) => g.id === id)!.sections!.map((s) => s.id);
  assert.deepEqual(ids("listing"), ["designs", "product"]);
  assert.deepEqual(ids("studio"), ["niche", "studio", "personal"]);
  assert.ok(!NAV_GROUPS.flatMap((g) => g.items).some((i) => i.href === "/studyo/fiyatlar"));
  assert.deepEqual(activeNavKeys("/studyo/sablonlar/abc"), ["studio", "studio/personal"]);
  assert.deepEqual(activeNavKeys("/katalog/kirp"), ["listing", "listing/designs"]);
  assert.deepEqual(activeNavKeys("/settings"), ["system"]);
  assert.deepEqual(activeNavKeys("/"), ["main"]);
});
