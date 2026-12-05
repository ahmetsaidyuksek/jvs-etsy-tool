import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_BADGES, MAX_BADGE_TEXT, MAX_BADGE_TEXTS, parseBadges, sanitizeBadges } from "./badges";

test("mockup etiketleri: bozuk/bos ayar varsayilana duser (acik); acikca kapatilan kapali kalir", () => {
  assert.deepEqual(parseBadges(null), DEFAULT_BADGES);
  assert.deepEqual(parseBadges("{bozuk"), DEFAULT_BADGES);
  assert.equal(parseBadges(null).enabled, true);
  assert.equal(sanitizeBadges({ enabled: false }).enabled, false);
});

test("mockup etiketleri: yazilar kirpilir ve sinirlanir, gecersiz secimler varsayilana duser", () => {
  const b = sanitizeBadges({ enabled: true, texts: ["  Made in USA ", "", "x".repeat(60), "a", "b", "c"], colorPosition: "middle", theme: "neon", accent: "red", scale: 9 });
  assert.equal(b.enabled, true);
  assert.equal(b.texts.length, MAX_BADGE_TEXTS);
  assert.equal(b.texts[0], "Made in USA");
  assert.equal(b.texts[1].length, MAX_BADGE_TEXT);
  assert.equal(b.colorPosition, DEFAULT_BADGES.colorPosition);
  assert.equal(b.theme, DEFAULT_BADGES.theme);
  assert.equal(b.accent, DEFAULT_BADGES.accent);
  assert.equal(b.scale, 1.6);
});
