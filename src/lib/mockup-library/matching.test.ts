import assert from "node:assert/strict";
import { test } from "node:test";
import { groupPlanByColor, missingColors, overrideFor, planAutoMatch, reorderWithinGroup, sortLinks, type MatchMockup, type ProfileLinkDTO } from "./matching";

const mk = (id: string, colorName: string, status = "uploaded"): MatchMockup => ({ id, colorName, status });

test("planAutoMatch: buyuk/kucuk harf duyarsiz, override yalnizca ad farkliysa", () => {
  const plan = planAutoMatch(["Black", "White", "Navy"], [mk("a", "Black"), mk("b", "white"), mk("c", "Red"), mk("d", "  NAVY ")], new Set());
  assert.deepEqual(plan, [
    { mockupId: "a", colorValue: "Black", override: null },
    { mockupId: "b", colorValue: "White", override: "White" },
    { mockupId: "d", colorValue: "Navy", override: "Navy" },
  ]);
});

test("planAutoMatch: bagli olanlar, yuklenmemisler ve tekrarlar atlanir", () => {
  const plan = planAutoMatch(["Black", "black"], [mk("a", "Black"), mk("b", "Black"), mk("p", "Black", "pending"), mk("f", "Black", "failed")], new Set(["a"]));
  assert.deepEqual(plan.map((p) => p.mockupId), ["b"]);
  assert.deepEqual(planAutoMatch([], [mk("a", "Black")], new Set()), []);
});

test("groupPlanByColor + overrideFor", () => {
  const g = groupPlanByColor([
    { mockupId: "a", colorValue: "Black", override: null },
    { mockupId: "b", colorValue: "White", override: null },
    { mockupId: "c", colorValue: "Black", override: null },
  ]);
  assert.deepEqual(g, [{ colorValue: "Black", mockupIds: ["a", "c"] }, { colorValue: "White", mockupIds: ["b"] }]);
  assert.equal(overrideFor("Navy", "Navy"), null);
  assert.equal(overrideFor("Navy", "Blue"), "Navy");
});

test("missingColors: yalnizca yuklenmis mockup sayilir, override etkin renktir", () => {
  const mockups = new Map([mk("a", "Black"), mk("b", "Red"), mk("p", "White", "pending")].map((m) => [m.id, m] as const));
  const links: ProfileLinkDTO[] = [
    { mockupId: "a", colorValue: null, rank: 1 },
    { mockupId: "b", colorValue: "Navy", rank: 2 },
    { mockupId: "p", colorValue: null, rank: 3 },
  ];
  assert.deepEqual(missingColors(["Black", "White", "Navy", "Red"], links, mockups), ["White", "Red"]);
  assert.deepEqual(missingColors([], links, mockups), []);
});

test("sortLinks / reorderWithinGroup: yalnizca grup icinde yer degistirir", () => {
  const colorOf: Record<string, string> = { a: "Black", b: "White", c: "Black", d: "Black" };
  const groupOf = (l: ProfileLinkDTO) => colorOf[l.mockupId];
  const links: ProfileLinkDTO[] = [
    { mockupId: "a", colorValue: null, rank: 1 },
    { mockupId: "b", colorValue: null, rank: 2 },
    { mockupId: "c", colorValue: null, rank: 3 },
    { mockupId: "d", colorValue: null, rank: 3 },
  ];
  assert.deepEqual(sortLinks([...links].reverse()).map((l) => l.mockupId), ["a", "b", "c", "d"]);
  assert.deepEqual(reorderWithinGroup(links, groupOf, "c", "up"), ["c", "b", "a", "d"]);
  assert.deepEqual(reorderWithinGroup(links, groupOf, "a", "down"), ["c", "b", "a", "d"]);
  assert.deepEqual(reorderWithinGroup(links, groupOf, "a", "up"), ["a", "b", "c", "d"]);
  assert.deepEqual(reorderWithinGroup(links, groupOf, "d", "down"), ["a", "b", "c", "d"]);
  assert.deepEqual(reorderWithinGroup(links, groupOf, "b", "down"), ["a", "b", "c", "d"]);
  assert.deepEqual(reorderWithinGroup(links, groupOf, "zzz", "up"), ["a", "b", "c", "d"]);
});
