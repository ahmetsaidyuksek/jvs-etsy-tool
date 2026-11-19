// Profil formu "yukle -> kaydet" gidis-donus denetimi: dev.db'nin KOPYASI uzerinde calisir (dev.db'ye, Turso'ya, Etsy'ye dokunmaz).
// Calistirma:  npx --yes tsx@4.20.6 scripts/variation-form-roundtrip.ts [kopya-yolu]
// 1) Uretim bicimli profil (20 beden/4 grup x 20 renk, "both", 174 kapali kombinasyon) ESKI alanlarla yazilir,
// 2) 3 varyasyonlu profil (grup / renk / stil) genel girdiyle yazilir,
// 3) her biri: DTO -> form (formFromModel) -> girdi (formToInput) -> updateProfile -> yeniden oku; etkin fiyat/maliyet/etkin
//    degerleri ve kayitli model degismemeli.
import "../src/test-support/server-only-stub";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const copy = process.argv[2] ?? path.join(fs.mkdtempSync(path.join(os.tmpdir(), "var-form-rt-")), "dev-copy.db");
fs.copyFileSync(path.join(root, "dev.db"), copy);
process.env.DATABASE_URL = `file:${copy.split(path.sep).join("/")}`;
delete process.env.TURSO_AUTH_TOKEN;

const ok = (m: string) => console.log(`  ok - ${m}`);

async function main() {
  const { prisma } = await import("../src/lib/db");
  const repo = await import("../src/lib/repositories/profiles");
  const { listCells, resolvePriceMode } = await import("../src/lib/variations/combos");
  const { productionLegacy } = await import("../src/test-support/production-profile");
  const { formFromModel, formToInput, baseOf } = await import("../src/components/profiles/variation-state");
  const { dollars } = await import("../src/components/profiles/money");
  type ProfileInput = import("../src/lib/profiles/types").ProfileInput;

  const d = (c: number | null | undefined) => (c == null ? null : c / 100);

  async function roundTrip(id: string, label: string) {
    const before = (await repo.getProfile(id))!;
    const base = baseOf(dollars(before.price), dollars(before.baseCostCents));
    const mode = resolvePriceMode(before.variationModel, base);
    const modelBefore = { ...before.variationModel, priceMode: mode };
    const form = formFromModel(before.variationModel, mode);
    const input = formToInput(form);
    const full: ProfileInput = {
      name: before.name,
      description: before.description,
      price: before.price / 100,
      baseCost: d(before.baseCostCents),
      buyerShipping: d(before.buyerShippingCents),
      variations: input,
    };
    const saved = (await repo.updateProfile(id, full))!;
    const after = saved.variationModel;
    const a = listCells(modelBefore, base);
    const b = listCells(after, base);
    assert.equal(b.length, a.length, `${label}: kombinasyon sayisi`);
    const pick = (cs: typeof a) => cs.map((c) => [c.keys.join("|"), c.priceCents, c.costCents, c.enabled]);
    assert.deepEqual(pick(b), pick(a), `${label}: etkin fiyat/maliyet/etkin degerleri degismemeli`);
    assert.equal(after.priceMode, mode, `${label}: fiyat kipi`);
    assert.deepEqual(after.variations.map((v) => [v.name, v.isColor, v.values.map((x) => x.value)]), modelBefore.variations.map((v) => [v.name, v.isColor, v.values.map((x) => x.value)]));
    // ikinci tur: kayit sabit nokta olmali
    const again = (await repo.getProfile(id))!;
    const form2 = formFromModel(again.variationModel, resolvePriceMode(again.variationModel, base));
    assert.deepEqual(JSON.parse(JSON.stringify(formToInput(form2))), JSON.parse(JSON.stringify(input)), `${label}: ikinci tur ayni girdi`);
    ok(`${label}: ${a.length} kombinasyon, ${a.filter((c) => !c.enabled).length} kapali, kip ${mode} — degismedi`);
  }

  // 1) uretim bicimi (eski alanlarla)
  const legacy = productionLegacy("both");
  const prod = await repo.createProfile({
    name: `RT Prod Shape ${Date.now()}`,
    description: "d",
    price: 24.99,
    baseCost: 11,
    sizeName: legacy.sizeName,
    sizes: legacy.sizes.map((s) => ({ value: s.value, price: d(s.priceCents), cost: d(s.costCents) })),
    colorName: legacy.colorName,
    colors: legacy.colors.map((c) => ({ value: c.value, shade: c.shade, price: d(c.priceCents), cost: d(c.costCents) })),
    cells: legacy.cellOverrides.map((c) => ({ size: c.size, color: c.color, price: d(c.priceCents), cost: d(c.costCents), ...(c.enabled === false ? { enabled: false } : {}) })),
    priceVaryOn: "both",
    sizeGroups: legacy.sizeGroupPrices.map((g) => ({ group: g.group, price: d(g.priceCents), cost: d(g.costCents) })),
  });
  ok(`uretim bicimli profil olusturuldu: ${prod.name}`);
  await roundTrip(prod.id, "uretim bicimi (both)");

  // 2) 3 varyasyonlu (genel girdi)
  const three = await repo.createProfile({
    name: `RT Three Variations ${Date.now()}`,
    description: "d",
    price: 22,
    baseCost: 9,
    variations: {
      priceMode: "variation:0",
      variations: [
        {
          name: "Size",
          isColor: false,
          values: ["Short Sleeve / S", "Short Sleeve / M", "Long Sleeve / S", "Long Sleeve / M"].map((value, i) => ({ value, price: i === 3 ? 30 : null })),
          groups: [{ group: "Short Sleeve", price: 24, cost: 10 }],
        },
        { name: "Color", isColor: true, values: [{ value: "White", shade: "light" }, { value: "Black", shade: "dark" }, { value: "Navy", shade: "dark" }] },
        { name: "Style", isColor: false, values: [{ value: "Front" }, { value: "Back" }] },
      ],
      combos: [
        { keys: ["Short Sleeve / S", "White", "Back"], enabled: false },
        { keys: ["Long Sleeve / M", "Navy", "Front"], price: 35, enabled: false },
      ],
    },
  });
  ok(`3 varyasyonlu profil olusturuldu: ${three.name}`);
  await roundTrip(three.id, "3 varyasyon (variation:0)");

  // kip degisiklikleri bilgi kaybettirmez (saklanan ayarlar kalir)
  await prisma.$disconnect();
  console.log(`\nKopya DB: ${copy}`);
  console.log("TAMAM");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
