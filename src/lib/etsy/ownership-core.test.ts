// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/etsy/ownership-core.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { listingInputSchema } from "../listing-types";
import { classifyEtsyWritePath, requestsActiveState } from "./ownership-core";

test("ilan alt yolları ilan kimliğine çözülür", () => {
  for (const method of ["PATCH", "PUT", "POST", "DELETE"]) {
    assert.deepEqual(classifyEtsyWritePath(method, "/listings/123"), { kind: "listing", id: "123" });
    assert.deepEqual(classifyEtsyWritePath(method, "/listings/123/inventory"), { kind: "listing", id: "123" });
    assert.deepEqual(classifyEtsyWritePath(method, "/shops/9/listings/123"), { kind: "listing", id: "123" });
    assert.deepEqual(classifyEtsyWritePath(method, "/shops/9/listings/123/images/55"), { kind: "listing", id: "123" });
    assert.deepEqual(classifyEtsyWritePath(method, "/shops/9/listings/123/personalization"), { kind: "listing", id: "123" });
    assert.deepEqual(classifyEtsyWritePath(method, "/shops/9/listings/123/properties/200"), { kind: "listing", id: "123" });
    assert.deepEqual(classifyEtsyWritePath(method, "/shops/9/listings/123/variation-images"), { kind: "listing", id: "123" });
  }
});

test("bölüm yolları bölüm kimliğine çözülür", () => {
  assert.deepEqual(classifyEtsyWritePath("PUT", "/shops/9/sections/901"), { kind: "section", id: "901" });
  assert.deepEqual(classifyEtsyWritePath("DELETE", "/shops/9/sections/901"), { kind: "section", id: "901" });
});

test("mağaza düzeyinde oluşturma (POST) serbest, diğer yöntemler ve yollar reddedilir", () => {
  assert.deepEqual(classifyEtsyWritePath("POST", "/shops/9/listings"), { kind: "create" });
  assert.deepEqual(classifyEtsyWritePath("POST", "/shops/9/sections"), { kind: "create" });
  assert.equal(classifyEtsyWritePath("PUT", "/shops/9/listings").kind, "unknown");
  assert.equal(classifyEtsyWritePath("DELETE", "/shops/9/sections").kind, "unknown");
  assert.equal(classifyEtsyWritePath("POST", "/listings").kind, "unknown");
  assert.equal(classifyEtsyWritePath("POST", "/shops/9/shipping-profiles").kind, "unknown");
  assert.equal(classifyEtsyWritePath("PATCH", "/shops/9/listings/abc").kind, "unknown");
  assert.equal(classifyEtsyWritePath("PATCH", "/shops/9/listings/0").kind, "unknown");
});

test("yol hileleri (.., kodlanmış eğik çizgi, büyük harf, sorgu) sınıflandırmayı atlatamaz", () => {
  assert.equal(classifyEtsyWritePath("DELETE", "/shops/9/listings/../shipping-profiles/1").kind, "unknown");
  assert.equal(classifyEtsyWritePath("DELETE", "/shops/9/listings/%2e%2e/1").kind, "unknown");
  assert.equal(classifyEtsyWritePath("DELETE", "/shops/9/listings/1%2F..").kind, "unknown");
  assert.deepEqual(classifyEtsyWritePath("DELETE", "/Shops/9/LISTINGS/123?legacy=false"), { kind: "listing", id: "123" });
  assert.deepEqual(classifyEtsyWritePath("DELETE", "//listings//123"), { kind: "listing", id: "123" });
});

test("state: active isteği her gövde biçiminde yakalanır", () => {
  assert.equal(requestsActiveState({ json: { state: "active" } }), true);
  assert.equal(requestsActiveState({ json: { state: "ACTIVE" } }), true);
  assert.equal(requestsActiveState({ query: { state: "active" } }), true);
  assert.equal(requestsActiveState({ urlencoded: new URLSearchParams({ state: "active" }) }), true);
  const form = new FormData();
  form.set("state", "active");
  assert.equal(requestsActiveState({ form }), true);
  assert.equal(requestsActiveState({ json: { state: "draft" } }), false);
  assert.equal(requestsActiveState({ json: { state: "inactive" } }), false);
  assert.equal(requestsActiveState({ json: { title: "x" } }), false);
});

test("listingInputSchema etsyListingId'yi atar (istemci Etsy kimliği yazamaz)", () => {
  const parsed = listingInputSchema.parse({
    title: "Cat T-Shirt",
    description: "Soft cotton tee",
    price: 19.99,
    etsyListingId: "999",
    etsyCreatedAt: "2026-01-01",
    origin: "app",
  });
  assert.equal("etsyListingId" in parsed, false);
  assert.equal("etsyCreatedAt" in parsed, false);
  assert.equal("origin" in parsed, false);
  const partial = listingInputSchema.partial().parse({ etsyListingId: "999", title: "Another title" });
  assert.equal("etsyListingId" in partial, false);
});
