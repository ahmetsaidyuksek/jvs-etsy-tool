// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/seasons/seasons.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SEASONS, SEASON_KEYS, lastYearWindow, occurrence, seasonDate, seasonStatus, timeline } from "./calendar";
import { addDays, diffDays, easterSunday, lastWeekday, nthWeekday } from "./dates";
import { NO_SEASON, effectiveSeason, parseSectionSeasons, sectionsBySeason, serializeSectionSeasons, setSectionSeason, suggestSeason } from "./mapping";

describe("tarih yardimcilari", () => {
  test("Paskalya (computus) bilinen yillar", () => {
    assert.equal(easterSunday(2024), "2024-03-31");
    assert.equal(easterSunday(2025), "2025-04-20");
    assert.equal(easterSunday(2026), "2026-04-05");
    assert.equal(easterSunday(2027), "2027-03-28");
  });
  test("n. hafta gunu ve son hafta gunu", () => {
    assert.equal(nthWeekday(2026, 5, 0, 2), "2026-05-10");
    assert.equal(lastWeekday(2026, 5, 1), "2026-05-25");
    assert.equal(lastWeekday(2025, 5, 1), "2025-05-26");
  });
  test("gun aritmetigi ay/yil sinirini ve artik yili asar", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2024-02-28", 1), "2024-02-29");
    assert.equal(diffDays("2026-03-28", "2026-10-25"), 211);
  });
});

describe("sezon tarihleri", () => {
  test("kural tabanli sezonlar 2026", () => {
    assert.equal(seasonDate("mothersDay", 2026), "2026-05-10");
    assert.equal(seasonDate("fathersDay", 2026), "2026-06-21");
    assert.equal(seasonDate("thanksgiving", 2026), "2026-11-26");
    assert.equal(seasonDate("blackFriday", 2026), "2026-11-27");
    assert.equal(seasonDate("easter", 2026), "2026-04-05");
    assert.equal(seasonDate("memorialDay", 2026), "2026-05-25");
    assert.equal(seasonDate("laborDay", 2026), "2026-09-07");
    assert.equal(seasonDate("superBowl", 2026), "2026-02-08");
    assert.equal(seasonDate("teacherWeek", 2026), "2026-05-04");
  });
  test("sabit tarihli sezonlar", () => {
    assert.equal(seasonDate("valentines", 2027), "2027-02-14");
    assert.equal(seasonDate("stPatricks", 2027), "2027-03-17");
    assert.equal(seasonDate("july4", 2027), "2027-07-04");
    assert.equal(seasonDate("backToSchool", 2027), "2027-08-01");
    assert.equal(seasonDate("halloween", 2027), "2027-10-31");
    assert.equal(seasonDate("christmas", 2027), "2027-12-25");
    assert.equal(seasonDate("newYear", 2027), "2027-01-01");
    assert.equal(seasonDate("pride", 2027), "2027-06-01");
    assert.equal(seasonDate("graduation", 2027), "2027-05-20");
  });
  test("tum anahtarlarin tanimi var, hazirlik sureleri", () => {
    assert.equal(SEASONS.length, SEASON_KEYS.length);
    const lead = (k: (typeof SEASON_KEYS)[number]) => SEASONS.find((s) => s.key === k)!.leadDays;
    assert.equal(lead("halloween"), 60);
    assert.equal(lead("christmas"), 75);
    assert.equal(lead("valentines"), 45);
  });
});

describe("durum ve zaman cizelgesi", () => {
  test("durum: hazirlik penceresi, yaklasiyor, gecti", () => {
    assert.equal(seasonStatus("2026-09-01", "2026-10-31", 60), "prep"); // 60 gun kaldi: pencere dahil
    assert.equal(seasonStatus("2026-08-31", "2026-10-31", 60), "soon");
    assert.equal(seasonStatus("2026-10-31", "2026-10-31", 60), "prep"); // bayram gunu hala hazirlik
    assert.equal(seasonStatus("2026-11-01", "2026-10-31", 60), "past");
  });
  test("occurrence: prepFrom = tarih - hazirlik suresi", () => {
    const o = occurrence("christmas", 2026, "2026-11-24");
    assert.equal(o.date, "2026-12-25");
    assert.equal(o.prepFrom, "2026-10-11");
    assert.equal(o.daysLeft, 31);
    assert.equal(o.status, "prep");
  });
  test("zaman cizelgesi: 12 ay, sirali, yil sinirini asar, her sezon bir kez (yeni gecmis olan haric)", () => {
    const tl = timeline("2026-11-24", 12);
    assert.ok(tl.every((o, i) => i === 0 || tl[i - 1].date <= o.date));
    assert.equal(tl[0].key, "veteransDay"); // 11 Kasim (14 gun icinde gecti) ilk
    assert.equal(tl[0].status, "past");
    assert.ok(tl.some((o) => o.key === "thanksgiving" && o.date === "2026-11-26"));
    assert.ok(tl.some((o) => o.key === "newYear" && o.date === "2027-01-01"));
    assert.ok(tl.some((o) => o.key === "halloween" && o.date === "2027-10-31"));
    const counts = new Map<string, number>();
    for (const o of tl) counts.set(o.key, (counts.get(o.key) ?? 0) + 1);
    // Yalnizca yeni gecmis bir sezon gelecek yilki tekrariyla iki kez gorunebilir
    for (const [k, n] of counts) assert.ok(n === 1 || (n === 2 && tl.some((o) => o.key === k && o.status === "past")), k);
    assert.equal(counts.size, SEASON_KEYS.length);
  });
  test("gecmis sezon kisa sure 'past' olarak kalir", () => {
    const tl = timeline("2026-11-04", 12);
    const hal = tl.find((o) => o.key === "halloween" && o.year === 2026);
    assert.equal(hal?.status, "past");
  });
  test("gecen yilin ayni pencere (kural tabanli bayram gecen yilin tarihine gore)", () => {
    const w = lastYearWindow("mothersDay", 2026);
    assert.equal(w.to, "2025-05-11");
    assert.equal(w.from, "2025-03-27");
    assert.equal(lastYearWindow("christmas", 2026).from, "2025-10-11");
  });
});

describe("bolum <-> sezon eslesmesi", () => {
  test("ad ve koda gore oneri", () => {
    assert.equal(suggestSeason("Halloween", "HAL"), "halloween");
    assert.equal(suggestSeason("Christmas", "CHR"), "christmas");
    assert.equal(suggestSeason("Xmas Vibes", "ZZZ"), "christmas");
    assert.equal(suggestSeason("Cadılar Bayramı", "CB"), "halloween");
    assert.equal(suggestSeason("Funny Mom Shirts", "FM"), "mothersDay");
    assert.equal(suggestSeason("Black Friday Deals", "BFD"), "blackFriday");
    assert.equal(suggestSeason("4th of July", "J4X"), "july4");
    assert.equal(suggestSeason("Teacher Life", "TL"), "teacherWeek");
    assert.equal(suggestSeason("Back to School", "BTS"), "backToSchool");
    assert.equal(suggestSeason("Cats", "CAT"), null);
    assert.equal(suggestSeason("Hallowed", "HLD"), null); // sozcuk icinde parca eslesmez
    assert.equal(suggestSeason("", ""), null);
  });
  test("kullanici secimi onerinin onune gecer; none = bilerek bagli degil", () => {
    const s = { id: "s1", name: "Halloween", code: "HAL" };
    assert.deepEqual(effectiveSeason({}, s), { key: "halloween", source: "auto" });
    assert.deepEqual(effectiveSeason({ s1: "christmas" }, s), { key: "christmas", source: "manual" });
    assert.deepEqual(effectiveSeason({ s1: NO_SEASON }, s), { key: null, source: "manual" });
    assert.deepEqual(effectiveSeason({}, { id: "s2", name: "Cats", code: "CAT" }), { key: null, source: "none" });
  });
  test("JSON okuma/yazma, bozuk veri guvenli", () => {
    const m = setSectionSeason(setSectionSeason({}, "a", "easter"), "b", NO_SEASON);
    assert.deepEqual(parseSectionSeasons(serializeSectionSeasons(m)), { a: "easter", b: "none" });
    assert.deepEqual(setSectionSeason(m, "a", null), { b: "none" });
    assert.deepEqual(parseSectionSeasons("{bozuk"), {});
    assert.deepEqual(parseSectionSeasons('{"a":"nope","b":3,"c":"pride"}'), { c: "pride" });
    assert.deepEqual(parseSectionSeasons("[1]"), {});
    assert.deepEqual(parseSectionSeasons(null), {});
  });
  test("sectionsBySeason sezona gore gruplar", () => {
    const secs = [
      { id: "1", name: "Halloween", code: "HAL" },
      { id: "2", name: "Spooky Cats", code: "SPK" },
      { id: "3", name: "Cats", code: "CAT" },
      { id: "4", name: "Xmas", code: "XMS" },
    ];
    const m = sectionsBySeason({ "4": "halloween" }, secs);
    assert.deepEqual(m.get("halloween"), ["1", "2", "4"]);
    assert.equal(m.has("christmas"), false);
  });
});
