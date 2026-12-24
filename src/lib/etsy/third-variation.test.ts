// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/etsy/third-variation.test.ts
// 3 varyasyonlu envanter: max_variations_supported=3 yalnızca uygulamanın kendi ilanı için gider; içe aktarılan ilan fetch'ten ÖNCE reddedilir.
// Genel yazma kilidi yalnızca test geçersiz kılmasıyla açılır (write-guard.ts değiştirilmez).
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, inBusinessScope } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import type { UpdateInventoryInput } from "./types";

let scratch: ScratchDb;
let prisma: typeof import("@/lib/db").prisma;
let RealEtsyApi: typeof import("./client").RealEtsyApi;
let EtsyOwnershipError: typeof import("./ownership-core").EtsyOwnershipError;

const IMPORTED_ID = "111111";
const APP_ID = "222222";

const pv = (id: number, name: string, value: string) => ({ property_id: id, property_name: name, value_ids: [] as number[], values: [value], scale_id: null });
const inventory: UpdateInventoryInput = {
  products: [
    {
      sku: "S",
      property_values: [pv(513, "Size", "S"), pv(514, "Color", "Black"), pv(516, "Style", "Plain")],
      offerings: [{ price: 20, quantity: 5, is_enabled: true, readiness_state_id: 1 }],
    },
  ],
  price_on_property: [],
  quantity_on_property: [],
  sku_on_property: [],
  readiness_state_on_property: [],
};

function makeApi() {
  const calls: { method: string; url: string; body?: string }[] = [];
  const fakeFetch = (async (input: URL | string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url: String(input), body: typeof init?.body === "string" ? init.body : undefined });
    return new Response(JSON.stringify({ products: [] }), { status: 200 });
  }) as typeof fetch;
  const store = {
    load: async () => ({ accessToken: "t", refreshToken: "r", expiresAt: new Date(Date.now() + 3_600_000) }),
    save: async () => {},
  };
  return { api: new RealEtsyApi(store, "9", { writesEnabled: true, fetch: fakeFetch }), calls };
}

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  await inBusinessScope(async () => {
    ({ prisma } = await import("@/lib/db"));
    ({ RealEtsyApi } = await import("./client"));
    ({ EtsyOwnershipError } = await import("./ownership-core"));
    const d = { description: "d", price: 1000 };
    await prisma.listing.create({ data: { ...d, title: "Imported", etsyListingId: IMPORTED_ID, origin: "imported" } });
    await prisma.listing.create({ data: { ...d, title: "App", etsyListingId: APP_ID, origin: "app", etsyCreatedAt: new Date() } });
  });
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

test("uygulama ilanı: PUT /listings/{id}/inventory?max_variations_supported=3, gövde 3 property_values", async () => {
  const { api, calls } = makeApi();
  await api.updateListingInventory(Number(APP_ID), inventory);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "PUT");
  const url = new URL(calls[0].url);
  assert.equal(url.pathname.endsWith(`/listings/${APP_ID}/inventory`), true);
  assert.equal(url.searchParams.get("max_variations_supported"), "3");
  assert.equal(JSON.parse(calls[0].body!).products[0].property_values.length, 3);
});

test("2 varyasyonda parametre gönderilmez", async () => {
  const { api, calls } = makeApi();
  const two = { ...inventory, products: inventory.products.map((p) => ({ ...p, property_values: p.property_values.slice(0, 2) })) };
  await api.updateListingInventory(Number(APP_ID), two);
  assert.equal(new URL(calls[0].url).searchParams.has("max_variations_supported"), false);
});

test("içe aktarılan ilan: parametre olsa da fetch'ten ÖNCE reddedilir (kilit gevşemedi)", async () => {
  const { api, calls } = makeApi();
  await assert.rejects(api.updateListingInventory(Number(IMPORTED_ID), inventory), (e: unknown) => e instanceof EtsyOwnershipError);
  assert.equal(calls.length, 0);
});
