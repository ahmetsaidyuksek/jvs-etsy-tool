// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync/push.test.ts
//
// Sahte Etsy (fetch) + sahte Drive (MediaSource) + geçici SQLite. Yazma kilidi YALNIZCA RealEtsyApi'ye enjekte edilen
// test geçersiz kılmasıyla açılır; write-guard.ts değiştirilmez.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import type { MediaMeta, MediaSource } from "./media";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let RealEtsyApi: typeof import("@/lib/etsy/client").RealEtsyApi;
let RateLimiter: typeof import("@/lib/etsy/rate-limit").RateLimiter;
let push: typeof import("./push");
let invMod: typeof import("./inventory");
let payload: typeof import("./payload");
let reqMod: typeof import("@/lib/etsy/requests");
let encode: typeof import("@/lib/etsy/encode");
let guard: typeof import("@/lib/etsy/write-guard");
let pers: typeof import("@/lib/personalization");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  ({ RealEtsyApi } = await import("@/lib/etsy/client"));
  ({ RateLimiter } = await import("@/lib/etsy/rate-limit"));
  push = await import("./push");
  invMod = await import("./inventory");
  payload = await import("./payload");
  reqMod = await import("@/lib/etsy/requests");
  encode = await import("@/lib/etsy/encode");
  guard = await import("@/lib/etsy/write-guard");
  pers = await import("@/lib/personalization");
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

// --- Sahte Etsy ---------------------------------------------------------------------------------

type Rec = {
  method: string;
  path: string;
  query: Record<string, string>;
  json?: unknown;
  form?: Record<string, string>;
  multipart?: { fields: Record<string, string>; file: { name: string; type: string; size: number } };
};
type Failure = { match: (r: Rec) => boolean; status: number; body: unknown; times: number; headers?: Record<string, string> };

let nextLid = 777;
let nextSectionId = 600;
function newFake() {
  const lid = nextLid++;
  return newFakeFor(lid);
}
function newFakeFor(lid: number) {
  const calls: Rec[] = [];
  const failures: Failure[] = [];
  const state = {
    images: [] as { listing_image_id: number; rank: number }[],
    videos: [] as { video_id: number }[],
    questions: [] as unknown[],
    products: 0,
    /** Doluysa GET /inventory bu urunleri doner (property_values + value_ids ile) */
    inventoryProducts: null as unknown[] | null,
    sections: [{ shop_section_id: 500, title: "Existing Sec" }] as { shop_section_id: number; title: string }[],
    nextImage: 9000,
    nextVideo: 7000,
    listingState: "draft",
    /** Etsy'de ceviri kaydi olan diller (PUT yalniz bunlar icin 200 doner; digerleri 404) */
    translations: new Set<string>(),
  };
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(status === 204 ? null : JSON.stringify(body), { status, headers });

  const fetchFn = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const rec: Rec = {
      method: init?.method ?? "GET",
      path: url.pathname.replace("/v3/application", ""),
      query: Object.fromEntries(url.searchParams.entries()),
    };
    const body = init?.body;
    if (body instanceof FormData) {
      const fields: Record<string, string> = {};
      let file: { name: string; type: string; size: number } | undefined;
      for (const [k, v] of body.entries()) {
        if (typeof v === "string") fields[k] = v;
        else file = { name: v.name, type: v.type, size: v.size };
      }
      rec.multipart = { fields, file: file! };
    } else if (body instanceof URLSearchParams) rec.form = Object.fromEntries(body.entries());
    else if (typeof body === "string") rec.json = JSON.parse(body);
    calls.push(rec);

    const f = failures.find((x) => x.times > 0 && x.match(rec));
    if (f) {
      f.times--;
      return json(f.status, f.body, f.headers);
    }
    const p = rec.path;
    const m = rec.method;
    if (m === "GET" && p === "/shops/9/sections") return json(200, { results: state.sections });
    if (m === "POST" && p === "/shops/9/sections") {
      const s = { shop_section_id: nextSectionId++, title: rec.form!.title };
      state.sections.push(s);
      return json(200, s);
    }
    if (m === "POST" && p === "/shops/9/listings") return json(201, { listing_id: lid, state: "draft" });
    if (m === "PATCH" && p === `/shops/9/listings/${lid}`) return json(200, { listing_id: lid, state: "draft" });
    if (m === "PUT" && p === `/listings/${lid}/inventory`) {
      state.products = (rec.json as { products: unknown[] }).products.length;
      return json(200, { products: [] });
    }
    if (m === "GET" && p === `/listings/${lid}`) return json(200, { listing_id: lid, state: state.listingState });
    if (m === "GET" && p === `/listings/${lid}/inventory`) {
      if (state.inventoryProducts) return json(200, { products: state.inventoryProducts });
      return json(200, { products: Array.from({ length: state.products }, () => ({ is_deleted: false })) });
    }
    if (m === "GET" && p === `/listings/${lid}/images`) return json(200, { count: state.images.length, results: state.images });
    if (m === "POST" && p === `/shops/9/listings/${lid}/images`) {
      const img = { listing_image_id: state.nextImage++, rank: Number(rec.multipart!.fields.rank) };
      state.images.push(img);
      return json(201, img);
    }
    const delImg = new RegExp(`^/shops/9/listings/${lid}/images/(\\d+)$`).exec(p);
    if (m === "DELETE" && delImg) {
      state.images = state.images.filter((i) => String(i.listing_image_id) !== delImg[1]);
      return json(204, null);
    }
    if (m === "POST" && p === `/shops/9/listings/${lid}/variation-images`) return json(200, { count: 0, results: [] });
    if (m === "GET" && p === `/listings/${lid}/videos`) return json(200, { results: state.videos });
    if (m === "POST" && p === `/shops/9/listings/${lid}/videos`) {
      const v = { video_id: state.nextVideo++ };
      state.videos = [v];
      return json(201, v);
    }
    const delVid = new RegExp(`^/shops/9/listings/${lid}/videos/(\\d+)$`).exec(p);
    if (m === "DELETE" && delVid) {
      state.videos = state.videos.filter((v) => String(v.video_id) !== delVid[1]);
      return json(204, null);
    }
    if (m === "GET" && p === `/listings/${lid}/personalization`) return json(200, { personalization_questions: state.questions });
    if (m === "POST" && p === `/shops/9/listings/${lid}/personalization`) {
      state.questions = (rec.json as { personalization_questions: unknown[] }).personalization_questions;
      return json(201, {});
    }
    if (m === "DELETE" && p === `/shops/9/listings/${lid}/personalization`) {
      state.questions = [];
      return json(204, null);
    }
    if (m === "PUT" && new RegExp(`^/shops/9/listings/${lid}/properties/\\d+$`).test(p)) return json(200, {});
    const trMatch = new RegExp(`^/shops/9/listings/${lid}/translations/([A-Za-z-]+)$`).exec(p);
    if (trMatch && m === "PUT") {
      if (!state.translations.has(trMatch[1])) return json(404, { error: "no translation" });
      return json(200, { language: trMatch[1] });
    }
    if (trMatch && m === "POST") {
      state.translations.add(trMatch[1]);
      return json(200, { language: trMatch[1] });
    }
    return json(404, { error: `fake: ${m} ${p} yok` });
  }) as typeof fetch;

  const store = {
    load: async () => ({ accessToken: "t", refreshToken: "r", expiresAt: new Date(Date.now() + 3_600_000) }),
    save: async () => {},
  };
  const api = new RealEtsyApi(store, "9", {
    writesEnabled: true,
    fetch: fetchFn,
    rateLimiter: new RateLimiter({ qps: 100_000 }),
  });
  return { id: lid, api, calls, failures, state, writes: () => calls.filter((c) => c.method !== "GET") };
}

// --- Sahte Drive ------------------------------------------------------------------------------------

const driveFiles = new Map<string, MediaMeta & { bytes: number }>();
const fakeMedia: MediaSource = {
  async describeDrive(id) {
    const f = driveFiles.get(id);
    if (!f) throw new Error(`Drive dosyası yok: ${id}`);
    return { name: f.name, mimeType: f.mimeType, size: f.size };
  },
  async downloadDrive(id) {
    const f = driveFiles.get(id);
    if (!f) throw new Error(`Drive dosyası yok: ${id}`);
    return { body: Buffer.alloc(f.bytes, 1), contentType: f.mimeType };
  },
  async describeUrl() {
    throw new Error("url yok");
  },
  async downloadUrl() {
    throw new Error("url yok");
  },
};

let seq = 0;
async function mkListing(
  over: {
    images?: number;
    imageMime?: string;
    video?: boolean;
    variations?: boolean;
    sectionId?: string | null;
    questions?: unknown[];
    origin?: string;
    state?: string;
    attributes?: unknown[];
    tags?: string[];
    title?: string;
    description?: string;
    skuId?: string | null;
    /** Gorsellerin renkleri (sirayla; null = renk yok) */
    imageColors?: (string | null)[];
  } = {},
) {
  const n = ++seq;
  const images = Array.from({ length: over.images ?? 1 }, (_, i) => {
    const id = `IMG${n}x${i}`;
    driveFiles.set(id, { name: `Mockup ${i + 1}.jpg`, mimeType: over.imageMime ?? "image/jpeg", size: 1000 + i, bytes: 1000 + i });
    return { url: `/api/drive/thumbnail/file/${id}`, rank: i + 1, driveFileId: id, source: "mockup", colorValue: over.imageColors?.[i] ?? null };
  });
  let videoDriveFileId: string | null = null;
  if (over.video) {
    videoDriveFileId = `VID${n}`;
    driveFiles.set(videoDriveFileId, { name: "tanitim.mp4", mimeType: "video/mp4", size: 5000, bytes: 5000 });
  }
  const row = await prisma.listing.create({
    data: {
      title: over.title ?? `Test Listing ${n}`,
      description: over.description ?? "Açıklama",
      skuId: over.skuId ?? null,
      price: 2499,
      quantity: 5,
      sku: `SKU-${n}`,
      tags: JSON.stringify(over.tags ?? ["shirt", "gift"]),
      materials: JSON.stringify(["cotton"]),
      styles: JSON.stringify(["Modern"]),
      taxonomyId: 1234,
      shippingProfileId: "55",
      returnPolicyId: "66",
      readinessStateId: "77",
      personalization: JSON.stringify(over.questions ?? []),
      attributes: JSON.stringify(over.attributes ?? []),
      origin: over.origin ?? "app",
      state: over.state ?? "draft",
      sectionId: over.sectionId ?? null,
      videoDriveFileId,
      images: { create: images },
      variations: over.variations
        ? {
            create: [
              { propertyName: "Size", value: "S", price: 2000, position: 0 },
              { propertyName: "Size", value: "M", price: 2500, position: 1 },
              { propertyName: "Color", value: "Black", position: 2 },
              { propertyName: "Color", value: "White", position: 3 },
            ],
          }
        : undefined,
    },
  });
  return row.id;
}

const textQ = {
  type: "text_input",
  text: "Personalization",
  instructions: "İsim yazın",
  required: false,
  maxChars: 50,
  maxFiles: null,
  options: [],
};

const depsOf = (f: ReturnType<typeof newFake>) => ({ api: f.api, media: fakeMedia, shopId: "9" });

// --- Testler ----------------------------------------------------------------------------------------

describe("form kodlayıcı", () => {
  test("diziler virgülle tek alan, boolean true/false, boş/null atlanır", () => {
    const out = encode.encodeFormFields({
      title: "A b",
      tags: ["a", "b c"],
      image_ids: [1, 2, 3],
      is_supply: false,
      should_auto_renew: true,
      materials: [],
      shop_section_id: null,
      price: 19.99,
      x: undefined,
    });
    assert.deepEqual(out, { title: "A b", tags: "a,b c", image_ids: "1,2,3", is_supply: "false", should_auto_renew: "true", price: "19.99" });
    assert.equal(encode.toUrlSearchParams(out).toString().includes("tags=a%2Cb+c"), true);
  });
  test("virgül içeren dizi elemanı reddedilir", () => {
    assert.throws(() => encode.encodeFormFields({ tags: ["a,b"] }), /commas/);
  });
});

describe("istek yükleri", () => {
  test("createDraftListing: form, sku ve state yok", async () => {
    const id = await mkListing({ variations: true });
    const l = (await (await import("@/lib/repositories/listings")).getListing(id))!;
    const r = payload.resolveListing(l, { defaults: await (await import("@/lib/settings")).getListingDefaults() });
    assert.deepEqual(r.errors, []);
    const spec = reqMod.req.createDraftListing("9", r.create!);
    assert.equal(spec.method, "POST");
    assert.equal(spec.path, "/shops/9/listings");
    assert.equal(spec.body.kind, "form");
    const fields = (spec.body as { fields: Record<string, string> }).fields;
    assert.equal("sku" in fields, false);
    assert.equal("state" in fields, false);
    assert.equal(fields.tags, "shirt,gift");
    assert.equal(fields.readiness_state_id, "77");
    assert.equal(fields.price, "20"); // en düşük teklif (Size S = $20)
    assert.equal(fields.styles, "Modern");
    assert.throws(() => reqMod.req.createDraftListing("9", { ...r.create!, state: "active" } as never), /state/);
  });
  test("updateListing: yalnızca izinli alanlar", async () => {
    const id = await mkListing();
    const l = (await (await import("@/lib/repositories/listings")).getListing(id))!;
    const r = payload.resolveListing(l, { defaults: await (await import("@/lib/settings")).getListingDefaults() });
    const keys = Object.keys((reqMod.req.updateListing("9", 1, r.update).body as { fields: Record<string, string> }).fields);
    const allowed = new Set([
      "image_ids", "title", "description", "materials", "should_auto_renew", "shipping_profile_id", "return_policy_id", "shop_section_id",
      "item_weight", "item_length", "item_width", "item_height", "item_weight_unit", "item_dimensions_unit", "is_taxable", "taxonomy_id",
      "tags", "who_made", "when_made", "is_supply", "production_partner_ids", "type",
    ]);
    for (const k of keys) assert.ok(allowed.has(k), `izinsiz alan: ${k}`);
    for (const k of ["price", "quantity", "sku", "styles", "state", "readiness_state_id"]) assert.equal(keys.includes(k), false, k);
  });
});

describe("envanter", () => {
  test("varyasyonsuz ilan: tek ürün, property_values boş, readiness dahil", async () => {
    const id = await mkListing();
    const l = (await (await import("@/lib/repositories/listings")).getListing(id))!;
    const inv = invMod.buildInventory(l, 77);
    assert.equal(inv.products.length, 1);
    assert.deepEqual(inv.products[0].property_values, []);
    assert.deepEqual(inv.products[0].offerings, [{ price: 24.99, quantity: 5, is_enabled: true, readiness_state_id: 77 }]);
    assert.equal(inv.products[0].sku, l.sku);
    assert.deepEqual(inv.price_on_property, []);
    assert.deepEqual(inv.readiness_state_on_property, []);
  });
  test("Size × Color: 4 ürün, price_on_property yalnızca Size, özel özellik 513/514", async () => {
    const id = await mkListing({ variations: true });
    const l = (await (await import("@/lib/repositories/listings")).getListing(id))!;
    const inv = invMod.buildInventory(l, 77);
    assert.equal(inv.products.length, 4);
    assert.deepEqual(inv.price_on_property, [513]);
    assert.deepEqual(inv.quantity_on_property, []);
    const pv = inv.products[0].property_values;
    assert.deepEqual(pv.map((p) => [p.property_id, p.property_name, p.value_ids]), [[513, "Size", []], [514, "Color", []]]);
    assert.ok(inv.products.every((p) => p.offerings[0].readiness_state_id === 77));
    assert.deepEqual(inv.products.map((p) => p.offerings[0].price), [20, 20, 25, 25]);
  });
  test("*_on_property kuralı: biri tüm özellikleri içeriyorsa diğerleri bos ya da tam", () => {
    assert.deepEqual(invMod.normalizeOnProperty([[513], [513, 514], []], [513, 514]), [[513, 514], [513, 514], []]);
    assert.deepEqual(invMod.normalizeOnProperty([[513], [], []], [513, 514]), [[513], [], []]);
  });
});

describe("gönderim hattı", () => {
  test("yayına hazırlık: görselsiz ilan gönderilmez (hiçbir Etsy yazması yok), deneme de hatayı gösterir", async () => {
    const id = await mkListing({ images: 0 });
    const f = newFake();
    await assert.rejects(() => push.runPush(id, depsOf(f)), /image/i);
    assert.equal(f.writes().length, 0);
    const plan = await push.buildPushPlan(id, depsOf(newFake()));
    assert.equal(plan.ok, false);
    assert.ok(plan.errors.some((e) => /image/i.test(e)));
  });

  test("yeni ilan: taslak, doğru sıra, hiçbir istekte state yok, ilan kimliği hemen kaydedilir", async () => {
    const sec = await prisma.section.create({ data: { name: "New App Sec", code: "NAS", origin: "app" } });
    const id = await mkListing({ images: 3, video: true, variations: true, sectionId: sec.id, questions: [textQ, pers.designQuestion(3)], attributes: [{ propertyId: 200, name: "Color", valueIds: [1], values: ["Red"], scaleId: null }] });
    const f = newFake();
    await push.runPush(id, depsOf(f));

    const w = f.writes().map((c) => `${c.method} ${c.path}`);
    assert.deepEqual(w, [
      "POST /shops/9/listings",
      `PUT /listings/${f.id}/inventory`,
      `POST /shops/9/listings/${f.id}/images`,
      `POST /shops/9/listings/${f.id}/images`,
      `POST /shops/9/listings/${f.id}/images`,
      `POST /shops/9/listings/${f.id}/videos`,
      `POST /shops/9/listings/${f.id}/personalization`,
      `PUT /shops/9/listings/${f.id}/properties/200`,
    ]);
    const create = f.writes()[0];
    assert.equal(create.form!.shop_section_id, undefined);
    assert.equal(JSON.stringify(f.calls).includes('"state"') || f.calls.some((c) => c.form && "state" in c.form), false);
    assert.equal(f.calls.every((c) => !(c.form && "state" in c.form)), true);
    assert.deepEqual(f.state.images.map((i) => i.rank), [1, 2, 3]);
    const row = await prisma.listing.findUnique({ where: { id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.equal(row!.etsyListingId, `${f.id}`);
    assert.ok(row!.etsyCreatedAt);
    assert.deepEqual(row!.images.map((i) => i.etsyImageId), ["9000", "9001", "9002"]);
    assert.equal(row!.etsyVideoId, "7000");
    assert.equal(row!.lastPushMode, "multi");
    assert.equal(row!.syncStatus, "synced");
    const log = push.parsePushLog(row!.pushLog)!;
    assert.deepEqual(log.steps.map((s) => s.status), ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "ok", "ok", "ok"]);
    const sectionRow = await prisma.section.findUnique({ where: { id: sec.id } });
    assert.equal(sectionRow!.etsySectionId, null);
    // görsel dosya adları/ranklar
    const up = f.writes().filter((c) => c.path.endsWith("/images"));
    assert.deepEqual(up.map((c) => c.multipart!.fields.rank), ["1", "2", "3"]);
    assert.equal(up[0].multipart!.file.type, "image/jpeg");
    assert.match(up[0].multipart!.file.name, /^01-Mockup_1\.jpg$/);
    // video
    assert.equal(f.writes().find((c) => c.path.endsWith("/videos"))!.multipart!.file.type, "video/mp4");
  });

  test("içe aktarılan bölüm yalnızca atanır; güncellenmez, oluşturulmaz", async () => {
    const sec = await prisma.section.create({ data: { name: "Imp Sec", code: "IMP", origin: "imported", etsySectionId: "501" } });
    const id = await mkListing({ sectionId: sec.id });
    const f = newFake();
    f.state.sections.push({ shop_section_id: 501, title: "Renamed" });
    await push.runPush(id, depsOf(f));
    assert.equal(f.writes().some((c) => c.path.includes("/sections")), false);
    assert.equal(f.writes().find((c) => c.path === "/shops/9/listings")!.form!.shop_section_id, "501");
  });

  test("A matching title never links the design folder to Etsy", async () => {
    const sec = await prisma.section.create({ data: { name: "existing sec", code: "EXS", origin: "app" } });
    const id = await mkListing({ sectionId: sec.id });
    const f = newFake();
    await push.runPush(id, depsOf(f));
    assert.equal(f.writes().some((c) => c.path === "/shops/9/sections"), false);
    assert.equal(f.writes().find(c => c.path === "/shops/9/listings")!.form!.shop_section_id, undefined);
    assert.equal((await prisma.section.findUniqueOrThrow({ where: { id: sec.id } })).etsySectionId, null);
  });

  test("foreign or deleted section blocks listing writes even when the title matches", async () => {
    const sec = await prisma.section.create({ data: { name: "Stale", code: "STL", etsySectionId: "99999" } });
    const id = await mkListing({ sectionId: sec.id });
    const f = newFake();
    await assert.rejects(push.runPush(id, depsOf(f)), /section/i);
    assert.equal(f.writes().length, 0);
    await assert.rejects(push.runPush(id, { ...depsOf(f), shopId: "42" }), /shop/i);
    assert.equal(f.writes().length, 0);
  });

  test("kişiselleştirme: çoklu soru reddedilir (400) -> tek metin sorusuna düşer, mod kaydedilir", async () => {
    const id = await mkListing({ questions: [textQ, pers.designQuestion(12)] });
    const f = newFake();
    f.failures.push({
      match: (r) => r.path.endsWith("/personalization") && r.method === "POST" && (r.json as { personalization_questions: unknown[] }).personalization_questions.length > 1,
      status: 400,
      body: { error: "Only a single text_input question is supported" },
      times: 1,
    });
    await push.runPush(id, depsOf(f));
    const posts = f.writes().filter((c) => c.path.endsWith("/personalization"));
    assert.equal(posts.length, 2);
    assert.equal(posts[0].query.supports_multiple_personalization_questions, "true");
    const fb = (posts[1].json as { personalization_questions: Record<string, unknown>[] }).personalization_questions;
    assert.deepEqual(fb, [
      { question_text: "Design number", instructions: "Enter the design number (1-12)", question_type: "text_input", required: true, max_allowed_characters: 2 },
    ]);
    const row = await prisma.listing.findUnique({ where: { id } });
    assert.equal(row!.lastPushMode, "fallback");
    const log = push.parsePushLog(row!.pushLog)!;
    assert.equal(log.warnings.length, 1);
    assert.match(log.warnings[0], /Personalization/);
  });

  test("hata görsel adımında: yeniden deneme ilanı yeniden oluşturmaz, tamamlanan adımları atlar", async () => {
    const id = await mkListing({ images: 3 });
    const f = newFake();
    f.failures.push({ match: (r) => r.method === "POST" && r.path.endsWith("/images") && r.multipart!.fields.rank === "2", status: 500, body: { error: "boom" }, times: 1 });
    await assert.rejects(push.runPush(id, depsOf(f)), /Images: .*500/);
    let row = await prisma.listing.findUnique({ where: { id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.equal(row!.syncStatus, "error");
    assert.match(row!.syncError!, /Images/);
    assert.deepEqual(row!.images.map((i) => i.etsyImageId), ["9000", null, null]);
    const creates1 = f.calls.filter((c) => c.method === "POST" && c.path === "/shops/9/listings").length;
    assert.equal(creates1, 1);

    const before = f.calls.length;
    await push.runPush(id, depsOf(f));
    const second = f.calls.slice(before);
    assert.equal(second.filter((c) => c.method === "POST" && c.path === "/shops/9/listings").length, 0);
    assert.equal(second.some((c) => (c.method === "PATCH" && !c.form!.image_ids) || (c.path.endsWith("/inventory") && c.method === "PUT")), false);
    assert.equal(second.filter((c) => c.method === "POST" && c.path.endsWith("/images")).length, 2); // 1. görsel yeniden yüklenmez
    row = await prisma.listing.findUnique({ where: { id }, include: { images: { orderBy: { rank: "asc" } } } });
    assert.equal(row!.syncStatus, "synced");
    assert.equal(row!.images.every((i) => i.etsyImageId), true);
    assert.equal(f.state.images.length, 3);
  });

  test("yeniden gönderim: yerelde kaldırılan görsel Etsy'den silinir, sıra image_ids ile kesinleşir", async () => {
    const id = await mkListing({ images: 3 });
    const f = newFake();
    await push.runPush(id, depsOf(f));
    const imgs = await prisma.listingImage.findMany({ where: { listingId: id }, orderBy: { rank: "asc" } });
    await prisma.listingImage.delete({ where: { id: imgs[1].id } });
    await prisma.listingImage.update({ where: { id: imgs[2].id }, data: { rank: 2 } });
    const before = f.calls.length;
    await push.runPush(id, depsOf(f));
    const w = f.calls.slice(before).filter((c) => c.method !== "GET");
    assert.ok(w.some((c) => c.method === "DELETE" && c.path === `/shops/9/listings/${f.id}/images/${imgs[1].etsyImageId}`));
    assert.equal(w.some((c) => c.method === "POST" && c.path.endsWith("/images")), false);
    assert.equal(f.state.images.length, 2);
    assert.equal(w.filter((c) => c.method === "POST" && c.path === "/shops/9/listings").length, 0);
  });

  test("video değişince eski silinir, yenisi yüklenir", async () => {
    const id = await mkListing({ video: true });
    const f = newFake();
    await push.runPush(id, depsOf(f));
    driveFiles.set("NEWVID", { name: "yeni.mp4", mimeType: "video/mp4", size: 6000, bytes: 6000 });
    await prisma.listing.update({ where: { id }, data: { videoDriveFileId: "NEWVID" } });
    const before = f.calls.length;
    await push.runPush(id, depsOf(f));
    const w = f.calls.slice(before).filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`);
    assert.ok(w.includes(`DELETE /shops/9/listings/${f.id}/videos/7000`));
    assert.ok(w.includes(`POST /shops/9/listings/${f.id}/videos`));
    assert.equal((await prisma.listing.findUnique({ where: { id } }))!.etsyVideoId, "7001");
  });

  test("içe aktarılan ilan reddedilir; hiçbir istek yok", async () => {
    const id = await mkListing({ origin: "imported" });
    const f = newFake();
    await assert.rejects(push.runPush(id, depsOf(f)), /was imported/);
    assert.equal(f.calls.length, 0);
  });

  test("WebP görsel net bir mesajla reddedilir; hiçbir yazma yok", async () => {
    const id = await mkListing({ images: 1, imageMime: "image/webp" });
    const f = newFake();
    await assert.rejects(push.runPush(id, depsOf(f)), /WebP|webp/);
    assert.equal(f.writes().length, 0);
  });

  test("durum active olsa bile state gönderilmez ve ilan taslak kalır", async () => {
    const id = await mkListing({ state: "active", images: 1 });
    const f = newFake();
    await push.runPush(id, depsOf(f));
    assert.equal(f.calls.some((c) => (c.form && "state" in c.form) || (c.json && JSON.stringify(c.json).includes('"state"'))), false);
  });

  test("Etsy hata gövdesi okunaklı Türkçe metne çevrilir (alan düzeyi dahil)", async () => {
    const id = await mkListing({});
    const f = newFake();
    f.failures.push({ match: (r) => r.method === "POST" && r.path === "/shops/9/listings", status: 400, body: { error: "Invalid title", errors: { title: ["too long"] } }, times: 1 });
    await assert.rejects(push.runPush(id, depsOf(f)), /Create or update listing: Etsy rejected the request \(400\): Invalid title \| title: too long/);
  });
});

let tplSeq = 0;
describe("şablon kodları (canlı çözümleme)", () => {
  async function mkSku(code: string, designs: number) {
    const sec = await prisma.section.create({ data: { name: `Sec ${code}`, code: code.slice(0, 3), origin: "imported", etsySectionId: String(900 + ++tplSeq) } });
    const sku = await prisma.sku.create({
      data: { sectionId: sec.id, number: 1, code, displayName: code, designs: { create: Array.from({ length: designs }, (_, i) => ({ number: i + 1 })) } },
    });
    return { sec, sku };
  }
  const createBody = (plan: Awaited<ReturnType<typeof push.buildPushPlan>>) => {
    const r = plan.steps.flatMap((s) => s.requests).find((x) => !x.read && x.method === "POST" && x.path.endsWith("/listings"));
    return (r!.body as { fields: Record<string, string> }).fields;
  };

  test("deneme ve gerçek gönderim açıklamayı çözülmüş gönderir; ilanda şablon kalır", async () => {
    const { sec, sku } = await mkSku("TPL-0001", 3);
    const tpl = "{title} / {sku} / {design} / {section} / {designs} designs / {colors} / {sizes} / {price} / {min_price}";
    const id = await mkListing({ variations: true, sectionId: sec.id, skuId: sku.id, description: tpl, title: "Cool Tee {sku}" });
    const f = newFake();
    f.state.sections.push({ shop_section_id: Number(sec.etsySectionId), title: sec.name });
    const plan = await push.buildPushPlan(id, depsOf(f));
    assert.equal(plan.ok, true, plan.errors.join("; "));
    const expected = "Cool Tee TPL-0001 / TPL-0001 / TPL-0001 / Sec TPL-0001 / 3 designs / Black, White / S, M / $24.99 / $20.00";
    assert.equal(createBody(plan).description, expected);
    assert.equal(createBody(plan).title, "Cool Tee TPL-0001");
    await push.runPush(id, depsOf(f));
    const created = f.writes().find((w) => w.method === "POST" && w.path.endsWith("/listings"))!;
    assert.equal(created.form!.description, expected);
    const row = await prisma.listing.findUnique({ where: { id } });
    assert.equal(row!.description, tpl);
    assert.equal(row!.title, "Cool Tee {sku}");
  });

  test("bilinmeyen kod uyarı verir, metinde aynen kalır", async () => {
    const id = await mkListing({ description: "Hello {foo} world" });
    const plan = await push.buildPushPlan(id, depsOf(newFake()));
    assert.equal(plan.ok, true, plan.errors.join("; "));
    assert.ok(plan.warnings.some((w) => w.includes("Unknown code: {foo}")));
    assert.equal(createBody(plan).description, "Hello {foo} world");
  });

  test("başlıkta {title} engellenir; çözülmüş başlık 140 charactersi aşarsa engellenir", async () => {
    const a = await push.buildPushPlan(await mkListing({ title: "Hi {title}" }), depsOf(newFake()));
    assert.equal(a.ok, false);
    assert.ok(a.errors.some((e) => e.includes("{title} cannot be used in the title")));
    const { sec, sku } = await mkSku("LONGSKU-0001", 1);
    const long = "x".repeat(135);
    const b = await push.buildPushPlan(await mkListing({ title: `${long}{sku}`, sectionId: sec.id, skuId: sku.id }), depsOf(newFake()));
    assert.equal(b.ok, false);
    assert.ok(b.errors.some((e) => e.includes("140")), b.errors.join("; "));
  });

  test("çözülmüş açıklama 13000 karakteri aşarsa engellenir", async () => {
    const plan = await push.buildPushPlan(await mkListing({ description: `${"a".repeat(12_995)}{sku}` }), depsOf(newFake()));
    assert.equal(plan.ok, false);
    assert.ok(plan.errors.some((e) => e.includes("13000")), plan.errors.join("; "));
  });
});

describe("deneme (dry run)", () => {
  function norm(r: Rec | { method: string; path: string; query?: Record<string, string>; body: import("@/lib/etsy/requests").EtsyRequestBody }) {
    return r;
  }
  void norm;

  test("plan, gerçek gönderimin yazma sırası ve gövdeleriyle birebir aynı", async () => {
    const sec = await prisma.section.create({ data: { name: "Plan Sec", code: "PLS", origin: "app" } });
    const id = await mkListing({ images: 2, video: true, variations: true, sectionId: sec.id, questions: [textQ, pers.designQuestion(4)], attributes: [{ propertyId: 200, name: "Color", valueIds: [1, 2], values: ["Red", "Blue"], scaleId: null }] });
    const f = newFake();
    const plan = await push.buildPushPlan(id, depsOf(f));
    assert.equal(plan.ok, true, plan.errors.join("; "));
    assert.equal(f.writes().length, 0, "deneme hiçbir şey yazmaz");
    assert.equal((await prisma.listing.findUnique({ where: { id } }))!.etsyListingId, null);
    const planned = plan.steps.flatMap((s) => s.requests).filter((r) => !r.read);

    await push.runPush(id, depsOf(f));
    const real = f.writes();
    assert.equal(planned.length, real.length);
    const sub = (s: string) => s.replace("{listing_id}", `${f.id}`).replace("{shop_section_id}", String(f.state.sections[f.state.sections.length - 1].shop_section_id)).replace(/\{new_image_\d+\}/g, "X");
    planned.forEach((p, i) => {
      const r = real[i];
      assert.equal(p.method, r.method, `#${i}`);
      assert.equal(sub(p.path), r.path, `#${i}`);
      assert.deepEqual(p.query ?? {}, r.query);
      if (p.body.kind === "form") assert.deepEqual(Object.fromEntries(Object.entries(p.body.fields).map(([k, v]) => [k, sub(v)])), r.form);
      if (p.body.kind === "json") assert.deepEqual(p.body.json, r.json);
      if (p.body.kind === "multipart") {
        assert.deepEqual(p.body.fields, r.multipart!.fields);
        assert.equal(p.body.file.filename, r.multipart!.file.name);
        assert.equal(p.body.file.contentType, r.multipart!.file.type);
        assert.equal(p.body.file.size, r.multipart!.file.size);
      }
    });
    const alt = plan.steps.find((s) => s.id === "personalization")!.alternatives;
    assert.equal(alt.length, 1);
  });

  test("doğrulama hataları planda görünür (kargo profili yok, 21 görsel)", async () => {
    const id = await mkListing({ images: 21 });
    await prisma.listing.update({ where: { id }, data: { shippingProfileId: null } });
    const plan = await push.buildPushPlan(id, depsOf(newFake()));
    assert.equal(plan.ok, false);
    assert.ok(plan.errors.some((e) => /No shipping profile selected/.test(e)));
    assert.ok(plan.errors.some((e) => /20 images/.test(e)));
  });
});

describe("varyasyon görselleri (renk -> mockup görseli)", () => {
  /** Size (513) x Color (514) envanteri: Etsy'nin dondurdugu value_ids ile. */
  const invProducts = [
    ["S", "Black"],
    ["M", "Black"],
    ["S", "White"],
    ["M", "White"],
  ].map(([size, color]) => ({
    is_deleted: false,
    property_values: [
      { property_id: 513, property_name: "Size", values: [size], value_ids: [size === "S" ? 11 : 12] },
      { property_id: 514, property_name: "Color", values: [color], value_ids: [color === "Black" ? 21 : 22] },
    ],
  }));
  const viCalls = (f: ReturnType<typeof newFake>) => f.calls.filter((c) => c.path.endsWith("/variation-images"));

  test("uygulama ilanı: her renk için ilk görsel, envanterden value_id ile POST variation-images", async () => {
    const id = await mkListing({ images: 4, variations: true, imageColors: [null, "White", "Black", "White"] });
    const f = newFake();
    f.state.inventoryProducts = invProducts;
    await push.runPush(id, depsOf(f));
    const vi = viCalls(f);
    assert.equal(vi.length, 1);
    assert.equal(vi[0].method, "POST");
    assert.equal(vi[0].path, `/shops/9/listings/${f.id}/variation-images`);
    // yuklenen gorsel kimlikleri sirayla 9000..9003; Black ilk: gorsel 3 (9002), White ilk: gorsel 2 (9001)
    assert.deepEqual(vi[0].json, {
      variation_images: [
        { property_id: 514, value_id: 21, image_id: 9002 },
        { property_id: 514, value_id: 22, image_id: 9001 },
      ],
    });
    // gorseller yuklendikten SONRA ve envanter okunduktan sonra gider
    const order = f.calls.map((c) => `${c.method} ${c.path}`);
    assert.ok(order.indexOf(`POST /shops/9/listings/${f.id}/variation-images`) > order.lastIndexOf(`POST /shops/9/listings/${f.id}/images`));
    const log = push.parsePushLog((await prisma.listing.findUnique({ where: { id } }))!.pushLog)!;
    assert.equal(log.steps.find((s) => s.id === "variationImages")!.status, "ok");
  });

  test("renkli görsel yoksa istek ve envanter okuması yapılmaz; gönderim sürer", async () => {
    const id = await mkListing({ images: 2, variations: true });
    const f = newFake();
    f.state.inventoryProducts = invProducts;
    await push.runPush(id, depsOf(f));
    assert.equal(viCalls(f).length, 0);
    // yalniz bir kez (reconcile) envanter okunur; varyasyon gorselleri adimi okuma yapmaz
    assert.equal(f.calls.filter((c) => c.method === "GET" && c.path.endsWith("/inventory")).length, 1);
  });

  test("rengi envanterde olmayan ya da görseli olmayan renk atlanır (Black görselsiz → yalnız White)", async () => {
    const id = await mkListing({ images: 2, variations: true, imageColors: ["White", "Green"] });
    const f = newFake();
    f.state.inventoryProducts = invProducts;
    await push.runPush(id, depsOf(f));
    const vi = viCalls(f);
    assert.equal(vi.length, 1);
    assert.deepEqual(vi[0].json, { variation_images: [{ property_id: 514, value_id: 22, image_id: 9000 }] });
    const log = push.parsePushLog((await prisma.listing.findUnique({ where: { id } }))!.pushLog)!;
    assert.ok(log.warnings.some((w) => /Green/.test(w)));
  });

  test("Etsy isteği reddederse gönderim BAŞARISIZ olmaz; uyarı yazılır", async () => {
    const id = await mkListing({ images: 2, variations: true, imageColors: ["Black", "White"] });
    const f = newFake();
    f.state.inventoryProducts = invProducts;
    f.failures.push({ match: (r) => r.path.endsWith("/variation-images"), status: 400, body: { error: "bad variation image" }, times: 5 });
    const plan = await push.runPush(id, depsOf(f));
    assert.ok(plan);
    const row = (await prisma.listing.findUnique({ where: { id } }))!;
    assert.equal(row.syncStatus, "synced");
    const log = push.parsePushLog(row.pushLog)!;
    assert.ok(log.warnings.some((w) => /variation images failed/.test(w)));
  });

  test("deneme planı: istek ve 'renk → görsel' notu görünür, hiçbir şey yazılmaz", async () => {
    const id = await mkListing({ images: 3, variations: true, imageColors: ["Black", null, "White"] });
    const f = newFake();
    const plan = await push.buildPushPlan(id, depsOf(f));
    assert.equal(plan.ok, true, plan.errors.join("; "));
    assert.equal(f.writes().length, 0);
    const step = plan.steps.find((s) => s.id === "variationImages")!;
    const w = step.requests.filter((r) => !r.read);
    assert.equal(w.length, 1);
    assert.equal(w[0].op, "updateVariationImages");
    assert.equal(w[0].method, "POST");
    assert.match(w[0].path, /\/variation-images$/);
    assert.ok(step.notes.some((n) => /Black → image 1/.test(n) && /White → image 3/.test(n)));
  });

  test("içe aktarılan ilan: hiçbir zaman variation-images isteği gitmez", async () => {
    const id = await mkListing({ images: 2, variations: true, imageColors: ["Black", "White"], origin: "imported" });
    const f = newFake();
    await assert.rejects(push.runPush(id, depsOf(f)));
    assert.equal(f.calls.length, 0);
  });
});

describe("ilan çevirileri (Etsy listing translations)", () => {
  async function withProfile(id: string, tpl: { language: string; title?: string | null; description: string; tags?: string[] }[]) {
    const profile = await prisma.listingProfile.create({ data: { name: `P${++seq}`, description: "d", price: 2000 } });
    for (const t of tpl) {
      await prisma.profileTranslation.create({
        data: { profileId: profile.id, language: t.language, title: t.title ?? null, description: t.description, tags: JSON.stringify(t.tags ?? []) },
      });
    }
    await prisma.listing.update({ where: { id }, data: { profileId: profile.id } });
    return profile.id;
  }
  const trCalls = (f: ReturnType<typeof newFake>) => f.calls.filter((c) => c.path.includes("/translations/"));

  test("profil şablonu: PUT 404 verince POST ile oluşturulur; tr (Etsy desteklemiyor) gönderilmez; satır kaydedilir", async () => {
    const id = await mkListing({ title: "Sunset Tee" });
    const sku = (await prisma.listing.findUnique({ where: { id } }))!.sku!;
    await withProfile(id, [
      { language: "de", title: "Sonnenuntergang T-Shirt {sku}", description: "Hallo {title}", tags: ["geschenk", "t-shirt"] },
      { language: "tr", description: "Merhaba" },
    ]);
    const f = newFake();
    await push.runPush(id, depsOf(f));
    const calls = trCalls(f);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [`PUT /shops/9/listings/${f.id}/translations/de`, `POST /shops/9/listings/${f.id}/translations/de`]);
    assert.equal(calls[1].form!.title, `Sonnenuntergang T-Shirt ${sku}`);
    assert.equal(calls[1].form!.tags, "geschenk,t-shirt");
    assert.equal(calls[1].form!.description, `Hallo Sonnenuntergang T-Shirt ${sku}`);
    assert.equal("state" in calls[1].form!, false);
    const rows = await prisma.listingTranslation.findMany({ where: { listingId: id } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].language, "de");
    assert.equal(rows[0].source, "profile");
    assert.ok(rows[0].etsySyncedAt);
  });

  test("Etsy'de çeviri varsa yalnızca PUT gider", async () => {
    const id = await mkListing();
    await withProfile(id, [{ language: "de", description: "Hallo" }]);
    const f = newFake();
    f.state.translations.add("de");
    await push.runPush(id, depsOf(f));
    assert.deepEqual(trCalls(f).map((c) => c.method), ["PUT"]);
  });

  test("elle çeviri korunur ve profil şablonuna ezilmez", async () => {
    const id = await mkListing();
    await withProfile(id, [{ language: "de", description: "Aus Profil" }]);
    await prisma.listingTranslation.create({ data: { listingId: id, language: "de", title: "Mein Titel", description: "Manuell", tags: "[]", source: "manual" } });
    const f = newFake();
    f.state.translations.add("de");
    await push.runPush(id, depsOf(f));
    const c = trCalls(f);
    assert.equal(c.length, 1);
    assert.equal(c[0].form!.description, "Manuell");
    assert.equal(c[0].form!.title, "Mein Titel");
    assert.equal((await prisma.listingTranslation.findFirst({ where: { listingId: id } }))!.source, "manual");
  });

  test("çeviri hatası gönderimi bozmaz; uyarı yazılır", async () => {
    const id = await mkListing();
    await withProfile(id, [{ language: "de", description: "Hallo" }]);
    const f = newFake();
    f.failures.push({ match: (r) => r.path.includes("/translations/"), status: 400, body: { error: "bad translation" }, times: 10 });
    await push.runPush(id, depsOf(f));
    const row = (await prisma.listing.findUnique({ where: { id } }))!;
    assert.equal(row.syncStatus, "synced");
    assert.ok(push.parsePushLog(row.pushLog)!.warnings.some((w) => /translation \(de\) failed/.test(w)));
    assert.equal((await prisma.listingTranslation.findFirst({ where: { listingId: id } }))!.etsySyncedAt, null);
  });

  test("şablonu olmayan profilde çeviri isteği gitmez", async () => {
    const id = await mkListing();
    const f = newFake();
    await push.runPush(id, depsOf(f));
    assert.equal(trCalls(f).length, 0);
  });

  test("deneme planı: PUT + yedek POST görünür, hiçbir şey yazılmaz ve satır oluşmaz", async () => {
    const id = await mkListing();
    await withProfile(id, [
      { language: "de", description: "Hallo" },
      { language: "tr", description: "Merhaba" },
    ]);
    const f = newFake();
    const plan = await push.buildPushPlan(id, depsOf(f));
    assert.equal(plan.ok, true, plan.errors.join("; "));
    assert.equal(f.writes().length, 0);
    const step = plan.steps.find((s) => s.id === "translations")!;
    assert.deepEqual(step.requests.filter((r) => !r.read).map((r) => `${r.method} ${r.path}`), ["PUT /shops/9/listings/{listing_id}/translations/de"]);
    assert.deepEqual(step.alternatives.map((r) => r.method), ["POST"]);
    assert.ok(step.notes.some((n) => /Etsy does not support "tr"/.test(n)));
    assert.equal(await prisma.listingTranslation.count({ where: { listingId: id } }), 0);
  });

  test("içe aktarılan ilan: çeviri isteği hiçbir zaman gitmez", async () => {
    const id = await mkListing({ origin: "imported" });
    await withProfile(id, [{ language: "de", description: "Hallo" }]);
    const f = newFake();
    await assert.rejects(push.runPush(id, depsOf(f)));
    assert.equal(f.calls.length, 0);
  });
});

describe("hız sınırı", () => {
  test("retry-after dikkate alınır (429 -> bekle -> yeniden dene)", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const limiter = new RateLimiter({ qps: 1000, now: () => t, sleep: async (ms) => void (sleeps.push(ms), (t += ms)) });
    const calls: number[] = [];
    const fetchFn = (async () => {
      calls.push(t);
      return calls.length === 1
        ? new Response(JSON.stringify({ error: "slow down" }), { status: 429, headers: { "retry-after": "2" } })
        : new Response(JSON.stringify({ shop_id: 9, user_id: 1, shop_name: "x" }), { status: 200 });
    }) as typeof fetch;
    const api = new RealEtsyApi(
      { load: async () => ({ accessToken: "t", refreshToken: "r", expiresAt: new Date(Date.now() + 3_600_000) }), save: async () => {} },
      "9",
      { fetch: fetchFn, rateLimiter: limiter },
    );
    await api.getShop();
    assert.equal(calls.length, 2);
    assert.ok(sleeps.some((s) => s >= 2000), `bekleme: ${sleeps.join(",")}`);
    assert.ok(calls[1] - calls[0] >= 2000);
  });

  test("token bucket: QPS aşılınca bekler; x-remaining-this-second=0 durdurur; x-remaining-today=0 hata", async () => {
    let t = 0;
    const sleeps: number[] = [];
    const l = new RateLimiter({ qps: 2, now: () => t, sleep: async (ms) => void (sleeps.push(ms), (t += ms)) });
    await l.acquire();
    await l.acquire();
    await l.acquire(); // 3. istek beklemeli
    assert.ok(sleeps.length > 0);
    sleeps.length = 0;
    l.noteResponse({ get: (n: string) => (n === "x-remaining-this-second" ? "0" : null) });
    await l.acquire();
    assert.ok(sleeps.some((s) => s >= 1000 - 1));
    l.noteResponse({ get: (n: string) => (n === "x-remaining-today" ? "0" : null) });
    await assert.rejects(l.acquire(), /daily/i);
  });
});

describe("kilitler", () => {
  test("yazma yalnızca production/main ortamında; test ve yayınlama kapalı", () => {
    assert.equal(guard.permitsShopWrites("production", "main"), true);
    for (const environment of [undefined, "development", "preview", "production"]) {
      for (const branch of [undefined, "preview", "feature/x", "main"]) {
        if (environment === "production" && branch === "main") continue;
        assert.equal(guard.permitsShopWrites(environment, branch), false);
      }
    }
    assert.equal(guard.ETSY_WRITES_ENABLED, false);
    assert.equal(guard.ETSY_BULK_PUSH_ENABLED, false);
    assert.equal(guard.ETSY_ALLOW_PUBLISH, false);
  });
});
