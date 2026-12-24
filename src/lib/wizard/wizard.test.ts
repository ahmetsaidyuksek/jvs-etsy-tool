// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/wizard/wizard.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { TemplateContext } from "@/lib/templates/listing-template";
import { preselectProfiles, parseRemembered, lastProfilesKey } from "./profiles";
import { applyTitlePattern } from "./title-pattern";
import { buildWizardHref, isStepReachable, parseIdList, parseWizardState, stepHref } from "./state";

const ctx: TemplateContext = {
  title: "",
  sku: "HAL-0007",
  section: "Halloween",
  designs: 2,
  colors: ["Black", "White"],
  sizes: ["S", "M"],
  priceCents: 2998,
  minPriceCents: 2998,
};

describe("sihirbaz durumu <-> URL", () => {
  test("bos sorgu yukleme adimi", () => {
    const s = parseWizardState({});
    assert.equal(s.step, "pick");
    assert.deepEqual(s.skus, []);
    assert.deepEqual(s.listings, []);
    assert.equal(s.section, undefined);
  });

  test("gecersiz adim ve kimlikler atilir", () => {
    const s = parseWizardState({ step: "hack", section: "a b", skus: "ok1,../x,ok1,ok2", listings: ["l1", "l2,l3"] });
    assert.equal(s.step, "pick");
    assert.equal(s.section, undefined);
    assert.deepEqual(s.skus, ["ok1", "ok2"]);
    assert.deepEqual(s.listings, ["l1", "l2", "l3"]);
  });

  test("kimlik listesi sinirlanir", () => {
    const many = Array.from({ length: 300 }, (_, i) => `id${i}`).join(",");
    assert.equal(parseIdList(many, 100).length, 100);
  });

  test("build -> parse gidis donus", () => {
    const state = { step: "text" as const, section: "sec1", skus: ["a", "b"], listings: ["x", "y", "z"] };
    const href = buildWizardHref(state);
    assert.equal(href, "/new-product?step=text&section=sec1&skus=a%2Cb&listings=x%2Cy%2Cz");
    const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
    assert.deepEqual(parseWizardState(sp), { ...state, auto: false });
  });

  test("varsayilan adim ve bos alanlar yazilmaz", () => {
    assert.equal(buildWizardHref({}), "/new-product");
    assert.equal(buildWizardHref({ step: "pick" }), "/new-product");
    assert.equal(buildWizardHref({ step: "upload" }), "/new-product?step=upload");
    assert.equal(buildWizardHref({ step: "review", listings: ["a"], auto: true }), "/new-product?step=review&listings=a&auto=1");
    assert.equal(buildWizardHref({ step: "mockup", section: "s" }), "/new-product?step=mockup&section=s");
  });

  test("adim erisilebilirligi", () => {
    const empty = parseWizardState({});
    assert.equal(isStepReachable(empty, "upload"), true);
    assert.equal(isStepReachable(empty, "pick"), true);
    assert.equal(isStepReachable(empty, "mockup"), false);
    assert.equal(isStepReachable(empty, "text"), false);
    const withSkus = parseWizardState({ section: "s", skus: "a" });
    assert.equal(isStepReachable(withSkus, "mockup"), true);
    assert.equal(isStepReachable(withSkus, "review"), true);
    assert.equal(stepHref(withSkus, "text"), "/new-product?step=text&section=s&skus=a");
  });
});

describe("profil on secimi", () => {
  const active = ["p1", "p2", "p3"];

  test("hafiza oncelikli, pasif profiller elenir", () => {
    const r = preselectProfiles({ activeIds: active, remembered: ["p3", "gone", "p1"], usage: [{ profileId: "p2", count: 9 }] });
    assert.equal(r.source, "remembered");
    assert.deepEqual(r.ids, ["p3", "p1"]);
  });

  test("hafiza yoksa bolumde kullanilanlar, sayiya gore", () => {
    const r = preselectProfiles({
      activeIds: active,
      remembered: [],
      usage: [
        { profileId: "p1", count: 2 },
        { profileId: "p2", count: 7 },
        { profileId: "old", count: 99 },
        { profileId: "p3", count: 0 },
      ],
    });
    assert.equal(r.source, "section");
    assert.deepEqual(r.ids, ["p2", "p1"]);
  });

  test("tek aktif profil secilir, aksi halde bos", () => {
    assert.deepEqual(preselectProfiles({ activeIds: ["only"] }), { ids: ["only"], source: "only" });
    assert.deepEqual(preselectProfiles({ activeIds: active }), { ids: [], source: "none" });
    assert.deepEqual(preselectProfiles({ activeIds: [] }), { ids: [], source: "none" });
  });

  test("en fazla max profil", () => {
    const r = preselectProfiles({ activeIds: active, remembered: active, max: 2 });
    assert.deepEqual(r.ids, ["p1", "p2"]);
  });

  test("hafiza degeri guvenle okunur", () => {
    assert.deepEqual(parseRemembered('["a","b"]'), ["a", "b"]);
    assert.deepEqual(parseRemembered("{bozuk"), []);
    assert.deepEqual(parseRemembered('{"a":1}'), []);
    assert.deepEqual(parseRemembered(null), []);
    assert.equal(lastProfilesKey("s1"), "etsy.mockup.lastProfiles.s1");
  });
});

describe("baslik kalibi", () => {
  test("kodlar saklanir (gonderimde cozulur) ya da simdi cozulur", () => {
    const keep = applyTitlePattern("{sku} Halloween Tee in {colors}", ctx, false);
    assert.equal(keep.title, "{sku} Halloween Tee in {colors}");
    assert.equal(keep.resolved, "HAL-0007 Halloween Tee in Black, White");
    assert.equal(keep.error, null);
    const now = applyTitlePattern("{sku} Halloween Tee in {colors}", ctx, true);
    assert.equal(now.title, "HAL-0007 Halloween Tee in Black, White");
  });

  test("bilinmeyen ve bos kodlar bildirilir", () => {
    const r = applyTitlePattern("{foo} {section}", { ...ctx, section: "" }, false);
    assert.deepEqual(r.unknown, ["{foo}"]);
    assert.deepEqual(r.empty, ["{section}"]);
  });

  test("{title} kullanilamaz, bos kalip hata, uzun baslik gecersiz", () => {
    assert.equal(applyTitlePattern("x {title}", ctx, false).error, "title-code");
    assert.equal(applyTitlePattern("   ", ctx, false).error, "empty");
    const long = applyTitlePattern("x".repeat(141), ctx, false);
    assert.equal(long.error, "invalid");
    assert.ok(long.detail);
  });
});
