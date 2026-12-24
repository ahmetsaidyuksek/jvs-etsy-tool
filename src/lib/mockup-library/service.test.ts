// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/mockup-library/service.test.ts
// Gecici SQLite; Drive'a hic cikilmaz (Drive bagli degil: Drive adi guncellemeleri sessizce atlanir).
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
type Svc = typeof import("./service");
let scratch: ScratchDb;
let prisma: Db;
let svc: Svc;

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["ProfileMockupLink", "LibraryMockup", "MockupColor", "ListingProfile"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

const BOX = { id: "b1", role: "front", x: 0.2, y: 0.2, w: 0.3, h: 0.3, alignH: "center", alignV: "top", rotation: 10, shading: 0.5 };

async function mk(colorId: string, extra: Partial<{ garmentType: string; genders: string[]; placements: string[]; views: string[]; viewNote: string; fileName: string; areas: unknown[]; status: string; drive: string | null }> = {}) {
  return prisma.libraryMockup.create({
    data: {
      colorId,
      garmentType: extra.garmentType ?? "",
      genders: JSON.stringify(extra.genders ?? []),
      placements: JSON.stringify(extra.placements ?? []),
      views: JSON.stringify(extra.views ?? []),
      viewNote: extra.viewNote ?? "",
      rank: 1,
      fileName: extra.fileName ?? "x.png",
      mimeType: "image/png",
      sizeBytes: 5,
      status: extra.status ?? "uploaded",
      driveFileId: extra.drive === undefined ? `drv-${Math.random().toString(36).slice(2)}` : extra.drive,
      printAreas: JSON.stringify(extra.areas ?? []),
    },
  });
}
const profile = (name: string) => prisma.listingProfile.create({ data: { name, description: "d", price: 100 } });

describe("renkler", () => {
  test("benzersiz (buyuk/kucuk harf ve bosluk duyarsiz), gecersiz karakter reddedilir, sira", async () => {
    await svc.createColor("Black", "dark");
    await svc.createColor("  Heather   Dust ", "light");
    await assert.rejects(svc.createColor("black", "dark"), /already exists/);
    await assert.rejects(svc.createColor("heather dust", "dark"), /already exists/);
    await assert.rejects(svc.createColor("a/b", "dark"), /character/);
    await assert.rejects(svc.createColor("  ", "dark"), /empty/);
    let st = await svc.getLibraryState();
    assert.deepEqual(st.colors.map((c) => [c.name, c.shade, c.rank]), [["Black", "dark", 1], ["Heather Dust", "light", 2]]);
    st = await svc.moveColor(st.colors[1].id, "up");
    assert.deepEqual(st.colors.map((c) => c.name), ["Heather Dust", "Black"]);
  });

  test("silme yalniz kullanilmayan renk icin", async () => {
    const st = await svc.createColor("Black", "dark");
    const c = st.colors[0];
    await mk(c.id);
    await assert.rejects(svc.deleteColor(c.id), /used by 1 blank mockup/);
    await prisma.libraryMockup.deleteMany({});
    const after = await svc.deleteColor(c.id);
    assert.equal(after.colors.length, 0);
  });

  test("yeniden adlandirma: mockup dosya adlari yenilenir, adla eslesen baglantilar eski adi korur (profil eslesmesi bozulmaz)", async () => {
    const st = await svc.createColor("Black", "dark");
    const c = st.colors[0];
    const m = await mk(c.id, { garmentType: "Hoodie", genders: ["Kadın"], fileName: "Black - Hoodie - Kadın.png" });
    const p = await profile("P1");
    await prisma.profileMockupLink.create({ data: { profileId: p.id, libraryMockupId: m.id, rank: 1 } });
    const p2 = await profile("P2");
    await prisma.profileMockupLink.create({ data: { profileId: p2.id, libraryMockupId: m.id, colorValue: "Siyah", rank: 1 } });
    await svc.createColor("Jet", "dark");
    await assert.rejects(svc.updateColor(c.id, { name: "jet" }), /already exists/);
    const after = await svc.updateColor(c.id, { name: "Jet Black", shade: "light" });
    assert.deepEqual([after.colors.find((x) => x.id === c.id)!.name, after.colors.find((x) => x.id === c.id)!.shade], ["Jet Black", "light"]);
    assert.equal(after.mockups[0].fileName, "Jet Black - Hoodie - Kadın.png");
    const links = await prisma.profileMockupLink.findMany({ orderBy: { profileId: "asc" } });
    const byProfile = new Map(links.map((l) => [l.profileId, l.colorValue]));
    assert.equal(byProfile.get(p.id), "Black"); // eski ad kalici override
    assert.equal(byProfile.get(p2.id), "Siyah"); // acik override aynen
    // profil icin etkin renk hala "Black"
    const resolved = await svc.getLinkedMockupsForGeneration(p.id);
    assert.equal(resolved[0].colorValue, "Black");
  });
});

describe("mockup guncelleme ve kutular", () => {
  test("alan degisince dosya adi kutuphanede benzersiz yeni kurala gore; renk degisimi", async () => {
    const a = (await svc.createColor("Black", "dark")).colors[0];
    const b = (await svc.createColor("White", "light")).colors.find((c) => c.name === "White")!;
    const m1 = await mk(a.id, { fileName: "Black - Short Sleeve.png", garmentType: "Short Sleeve" });
    await mk(b.id, { fileName: "White - Short Sleeve.png", garmentType: "Short Sleeve" });
    const st = await svc.updateLibraryMockup(m1.id, { colorId: b.id });
    const row = st.mockups.find((x) => x.id === m1.id)!;
    assert.equal(row.colorName, "White");
    assert.equal(row.fileName, "White - Short Sleeve (2).png"); // cakisma eki
    const st2 = await svc.updateLibraryMockup(m1.id, { garmentType: "Hoodie", genders: ["Kadın", "Erkek"], placements: ["Ön"], views: ["Model"], viewNote: "plaj" });
    assert.equal(st2.mockups.find((x) => x.id === m1.id)!.fileName, "White - Hoodie - Kadın + Erkek - Ön - Model - plaj.png");
    await assert.rejects(svc.updateLibraryMockup(m1.id, { viewNote: "x".repeat(41) }), /40 characters/);
  });

  test("kutular kutuphanedeki hedeflere uygulanir (profil siniri yok); kaynak etkilenmez", async () => {
    const c = (await svc.createColor("Black", "dark")).colors[0];
    const src = await mk(c.id, { areas: [BOX] });
    const t1 = await mk(c.id, { areas: [{ ...BOX, id: "old", role: "back" }] });
    const t2 = await mk(c.id);
    const res = await svc.applyBoxesToLibraryMockups(src.id, [BOX as never], [t1.id, t2.id, src.id, "missing"]);
    assert.equal(res.updated, 2);
    for (const id of [t1.id, t2.id]) {
      const areas = JSON.parse((await prisma.libraryMockup.findUniqueOrThrow({ where: { id } })).printAreas);
      assert.equal(areas.length, 1);
      assert.equal(areas[0].role, "front");
      assert.equal(areas[0].rotation, 10);
      assert.notEqual(areas[0].id, "b1");
    }
    await assert.rejects(svc.applyBoxesToLibraryMockups(src.id, [], ["missing"]), /valid target/);
  });
});

describe("profil baglantilari ve mockup uretimi", () => {
  test("link cozumleme: override > mockup rengi adi; yalniz yuklenmis; baglanti sirasi; ayni mockup iki profilde", async () => {
    const black = (await svc.createColor("Black", "dark")).colors[0];
    const white = (await svc.createColor("White", "light")).colors.find((c) => c.name === "White")!;
    const mBlack = await mk(black.id, { areas: [BOX], views: ["Ön"] });
    const mWhite = await mk(white.id);
    const mPending = await mk(white.id, { status: "pending", drive: null });
    const mSiyah = await mk(black.id);
    const p1 = await profile("P1");
    const p2 = await profile("P2");
    assert.equal(await svc.linkMockupsToProfile(p1.id, [mWhite.id, mBlack.id, mPending.id, mSiyah.id, "missing"]), 4);
    assert.equal(await svc.linkMockupsToProfile(p1.id, [mWhite.id]), 0); // tekrar baglanmaz
    await svc.setLinkColorValue(p1.id, mSiyah.id, "Siyah");
    await svc.linkMockupsToProfile(p2.id, [mBlack.id]);
    const r1 = await svc.getLinkedMockupsForGeneration(p1.id);
    assert.deepEqual(r1.map((r) => [r.id, r.colorValue]), [[mWhite.id, "White"], [mBlack.id, "Black"], [mSiyah.id, "Siyah"]]);
    assert.equal(r1[1].printAreas.length, 1);
    const r2 = await svc.getLinkedMockupsForGeneration(p2.id);
    assert.deepEqual(r2.map((r) => r.colorValue), ["Black"]);
    const dtos = await svc.getLinkedMockupDTOs(p1.id);
    assert.deepEqual(dtos.map((d) => [d.colorValue, d.colorName]), [["White", "White"], ["Black", "Black"], ["White", "White"], ["Siyah", "Black"]]);
    // baglanti kaldirma: mockup silinmez
    await svc.unlinkMockupFromProfile(p1.id, mBlack.id);
    assert.equal((await svc.getLinkedMockupsForGeneration(p1.id)).length, 2);
    assert.equal(await prisma.libraryMockup.count(), 4);
    const state = await svc.getLibraryState();
    assert.deepEqual(state.mockups.find((m) => m.id === mBlack.id)!.linkedProfiles.map((p) => p.name), ["P2"]);
    // profil silinince baglantilar cascade ile gider, mockup kalir
    await prisma.listingProfile.delete({ where: { id: p2.id } });
    assert.equal(await prisma.profileMockupLink.count({ where: { libraryMockupId: mBlack.id } }), 0);
    assert.equal(await prisma.libraryMockup.count(), 4);
  });
});

describe("profil eslestirme (faz 2)", () => {
  test("renge baglama override yazar; otomatik eslestirme harf duyarsiz, tekrarsiz; sira degistirme", async () => {
    await svc.createColor("Black", "dark");
    await svc.createColor("white", "light");
    const st = await svc.createColor("Red", "dark");
    const id = (n: string) => st.colors.find((c) => c.name === n)!.id;
    const mBlack = await mk(id("Black"));
    const mWhite = await mk(id("white"));
    const mRed = await mk(id("Red"));
    const mBlack2 = await mk(id("Black"));
    const mPending = await mk(id("Black"), { status: "pending", drive: null });
    const p = await profile("P");
    // elle: Red -> Navy (override), Black -> Black (override yok)
    assert.equal(await svc.linkMockupsToProfile(p.id, [mRed.id], "Navy"), 1);
    assert.equal(await svc.linkMockupsToProfile(p.id, [mBlack.id], "Black"), 1);
    let links = await svc.getProfileLinks(p.id);
    assert.deepEqual(links.map((l) => [l.mockupId, l.colorValue]), [[mRed.id, "Navy"], [mBlack.id, null]]);
    // otomatik: Black (mBlack2), White (mWhite, override "White"); Navy icin ad esleşmesi yok; pending atlanir
    assert.equal(await svc.autoMatchProfile(p.id, ["Black", "White", "Navy"]), 2);
    assert.equal(await svc.autoMatchProfile(p.id, ["Black", "White", "Navy"]), 0);
    links = await svc.getProfileLinks(p.id);
    const by = new Map(links.map((l) => [l.mockupId, l.colorValue]));
    assert.equal(by.get(mBlack2.id), null);
    assert.equal(by.get(mWhite.id), "White");
    assert.equal(by.has(mPending.id), false);
    const gen = await svc.getLinkedMockupsForGeneration(p.id);
    assert.deepEqual(gen.map((g) => g.colorValue).sort(), ["Black", "Black", "Navy", "White"]);
    // sira: Black grubunda mBlack2 yukari
    await svc.moveProfileLink(p.id, mBlack2.id, "up");
    links = await svc.getProfileLinks(p.id);
    assert.deepEqual(links.map((l) => l.mockupId).filter((x) => x === mBlack.id || x === mBlack2.id), [mBlack2.id, mBlack.id]);
    assert.deepEqual(links.map((l) => l.rank), [1, 2, 3, 4]);
  });
});

describe("ana görsel (profil + etkin renk başına en fazla bir)", () => {
  test("yeni ana, aynı etkin renkteki eskisini kaldırır; başka renk ve başka profil etkilenmez; çözümleme isPrimary taşır", async () => {
    const black = (await svc.createColor("Black", "dark")).colors[0];
    const white = (await svc.createColor("White", "light")).colors.find((c) => c.name === "White")!;
    const b1 = await mk(black.id, { garmentType: "Long Sleeve", genders: ["Kadın"], views: ["Ön"] });
    const b2 = await mk(black.id);
    const w1 = await mk(white.id);
    const p = await profile("PP");
    const other = await profile("PO");
    await svc.linkMockupsToProfile(p.id, [b1.id, b2.id, w1.id]);
    await svc.linkMockupsToProfile(other.id, [b1.id]);

    await svc.setLinkPrimary(p.id, b1.id, true);
    await svc.setLinkPrimary(p.id, w1.id, true);
    let links = await svc.getProfileLinks(p.id);
    assert.deepEqual(links.filter((l) => l.isPrimary).map((l) => l.mockupId).sort(), [b1.id, w1.id].sort());

    await svc.setLinkPrimary(p.id, b2.id, true); // Black grubunda b1 yerine b2
    links = await svc.getProfileLinks(p.id);
    assert.deepEqual(links.filter((l) => l.isPrimary).map((l) => l.mockupId).sort(), [b2.id, w1.id].sort());
    assert.equal((await svc.getProfileLinks(other.id))[0].isPrimary, false);

    await svc.setLinkPrimary(p.id, w1.id, false);
    assert.equal((await svc.getProfileLinks(p.id)).find((l) => l.mockupId === w1.id)!.isPrimary, false);
    await assert.rejects(svc.setLinkPrimary(p.id, "yok", true), /Link not found/);

    const resolved = await svc.getLinkedMockupsForGeneration(p.id);
    const r1 = resolved.find((r) => r.id === b1.id)!;
    assert.equal(r1.isPrimary, false);
    assert.equal(resolved.find((r) => r.id === b2.id)!.isPrimary, true);
    assert.equal(r1.garmentType, "Long Sleeve");
    assert.deepEqual(r1.genders, ["Kadın"]);
    assert.deepEqual(r1.views, ["Ön"]);
  });

  test("etkin renk: elle eşleştirilmiş (override) bağlantılar aynı renk grubunda sayılır", async () => {
    const black = (await svc.createColor("Black", "dark")).colors[0];
    const a = await mk(black.id);
    const b = await mk(black.id);
    const p = await profile("PX");
    await svc.linkMockupsToProfile(p.id, [a.id], "Siyah"); // override "Siyah"
    await svc.linkMockupsToProfile(p.id, [b.id]); // etkin "Black"
    await svc.setLinkPrimary(p.id, a.id, true);
    await svc.setLinkPrimary(p.id, b.id, true); // farkli etkin renk: ikisi de ana kalir
    assert.equal((await svc.getProfileLinks(p.id)).filter((l) => l.isPrimary).length, 2);
  });
});
