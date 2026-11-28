// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/niche/niche.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CATALOG_STYLES } from "@/lib/brand-catalog/data";
import type { EtsyActiveListing } from "@/lib/etsy/types";
import { SEASON_KEYS, occurrence, timeline } from "@/lib/seasons/calendar";
import { hanukkahStart } from "@/lib/seasons/dates";
import { suggestSeason } from "@/lib/seasons/mapping";
import { analyzeNiche, quantile, scoreNiche, tagStats, titleBigrams, toNicheListing, toUsd, topListings, type NicheListing } from "./analyze";
import { nicheDeadlines, urgencyRank } from "./deadlines";
import { apparelize, hasApparelWord, keywordTokens, normalizeKeyword, textMatchesKeyword } from "./keyword";
import { EVERGREEN_NICHES, NICHE_GROUPS, SEASON_NICHES, nicheKeyword, seasonNiche } from "./seasons-data";

const NOW = new Date("2026-11-29T12:00:00Z");
const nowTs = Math.floor(NOW.getTime() / 1000);
const daysAgo = (d: number) => nowTs - d * 86_400;

function listing(over: Partial<NicheListing> & { id: number }): NicheListing {
  return { title: "Teacher Valentine Shirt", tags: [], price: 24, favorites: 10, views: null, createdTs: daysAgo(100), shopId: over.id, url: `https://www.etsy.com/listing/${over.id}/x`, personalizable: false, ...over };
}

describe("anahtar sozcuk", () => {
  test("normalize, giyim sozcugu ekleme, anlamli sozcukler", () => {
    assert.equal(normalizeKeyword("  Teacher’s   VALENTINE!! Shirt "), "teachers valentine shirt");
    assert.equal(apparelize("teacher valentine"), "teacher valentine shirt");
    assert.equal(apparelize("christmas sweatshirt"), "christmas sweatshirt");
    assert.equal(hasApparelWord("boy mom tee"), true);
    assert.deepEqual(keywordTokens("funny dad shirt for the grill"), ["funny", "dad", "grill"]);
  });
  test("kapsam eslesmesi: tum anlamli sozcukler, cogul toleransli", () => {
    assert.equal(textMatchesKeyword("Funny Teachers Valentines Day Tee", "teacher valentine shirt"), true);
    assert.equal(textMatchesKeyword("Valentine Nurse Shirt", "teacher valentine shirt"), false);
    assert.equal(textMatchesKeyword("anything", "shirt"), false);
  });
});

describe("Etsy donusumu ve istatistik", () => {
  test("USD fiyat: converted_price onceligi, USD olmayan yok sayilir", () => {
    assert.equal(toUsd({ price: { amount: 2499, divisor: 100, currency_code: "USD" } }), 24.99);
    assert.equal(toUsd({ price: { amount: 2000, divisor: 100, currency_code: "EUR" }, converted_price: { amount: 2150, divisor: 100, currency_code: "USD" } }), 21.5);
    assert.equal(toUsd({ price: { amount: 2000, divisor: 100, currency_code: "EUR" } }), null);
    const raw: EtsyActiveListing = { listing_id: 5, title: "X", tags: [" Teacher Gift "], num_favorers: 3, original_creation_timestamp: 100, url: "https://etsy.com/listing/5?ref=x", shop_id: 9 };
    const l = toNicheListing(raw);
    assert.deepEqual(l.tags, ["teacher gift"]);
    assert.equal(l.createdTs, 100);
    assert.equal(topListings([l], NOW)[0].url, "https://etsy.com/listing/5");
  });
  test("quantile", () => {
    assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
    assert.equal(quantile([], 0.5), 0);
    assert.equal(quantile([7], 0.9), 7);
  });
  test("etiket sikligi ilan basina bir kez; arama sozcuklerinden olusan etiket isaretlenir", () => {
    const ls = [listing({ id: 1, tags: ["teacher shirt", "teacher shirt", "valentine"] }), listing({ id: 2, tags: ["teacher shirt", "retro"] })];
    const t = tagStats(ls, "teacher valentine shirt");
    assert.deepEqual(t[0], { tag: "teacher shirt", count: 2, share: 1, inKeyword: true });
    assert.equal(t.find((x) => x.tag === "retro")?.inKeyword, false);
  });
  test("baslik ikilileri: dolgu sozcukleri atilir, en az 2 kez gecenler", () => {
    const b = titleBigrams(["Retro Teacher Valentine Shirt", "Retro Teacher Shirt Gift", "Cute Dog"]);
    assert.deepEqual(b[0], { term: "retro teacher", count: 2 });
    assert.ok(!b.some((x) => x.term.includes("shirt")));
  });
});

describe("analiz ve puan", () => {
  const strong: NicheListing[] = Array.from({ length: 100 }, (_, i) =>
    listing({ id: i + 1, favorites: 200 - i, createdTs: daysAgo(i < 30 ? 40 : 400), shopId: 1000 + i, price: 20 + (i % 10), tags: ["teacher valentine", "teacher gift"], personalizable: i % 2 === 0 }),
  );
  const newest = Array.from({ length: 100 }, (_, i) => listing({ id: 5000 + i, createdTs: daysAgo(i * 0.1) }));

  test("metrikler: fiyat bandi, on sayfa favori, tazelik, magaza dagilimi, yeni ilan hizi", () => {
    const m = analyzeNiche({ keyword: "Teacher Valentine Shirt", total: 1200, sample: strong, newest, now: NOW });
    assert.equal(m.keyword, "teacher valentine shirt");
    assert.equal(m.sampleSize, 100);
    assert.equal(m.price?.min, 20);
    assert.equal(m.price?.max, 29);
    assert.equal(m.favorites.frontMedian, 176.5); // ilk 48: 200..153
    assert.equal(m.shops.frontUnique, 48);
    assert.equal(m.shops.frontTopShare, 0.02);
    assert.equal(m.age.frontNew180Share, 0.63); // 30/48
    assert.ok(m.newPerDay !== null && m.newPerDay > 9 && m.newPerDay < 11.5); // 100 ilan / ~9.9 gun
    assert.equal(m.personalizableShare, 0.5);
    assert.equal(m.apparelShare, 1);
    assert.ok(m.freshWinners > 0);
  });

  test("puan: guclu talep + dusuk rekabet + taze -> yuksek; zayif talep + dev rekabet + tek magaza -> dusuk", () => {
    const good = scoreNiche(analyzeNiche({ keyword: "x shirt", total: 1200, sample: strong, newest, now: NOW }));
    assert.equal(good.verdict, "high");
    assert.ok(good.reasons.some((r) => r.key === "demandHigh"));
    assert.ok(good.reasons.some((r) => r.key === "priceBand"));
    const weakSample = Array.from({ length: 100 }, (_, i) => listing({ id: i + 1, favorites: i % 3 === 0 ? 1 : 0, createdTs: daysAgo(900), shopId: i < 20 ? 1 : i }));
    const bad = scoreNiche(analyzeNiche({ keyword: "christmas shirt", total: 400_000, sample: weakSample, newest: [], now: NOW }));
    assert.equal(bad.verdict, "low");
    assert.ok(bad.reasons.some((r) => r.key === "competitionHigh"));
    assert.ok(bad.reasons.some((r) => r.key === "dominated"));
    assert.ok(bad.score < good.score);
  });

  test("cok az sonuc: puan 55 ile sinirli ve bilgilendirme nedeni", () => {
    const tiny = scoreNiche(analyzeNiche({ keyword: "x", total: 12, sample: strong.slice(0, 12), newest: [], now: NOW }));
    assert.ok(tiny.score <= 55);
    assert.ok(tiny.reasons.some((r) => r.key === "tooFew"));
  });

  test("bos ornek patlamaz", () => {
    const m = analyzeNiche({ keyword: "zzz", total: 0, sample: [], newest: [], now: NOW });
    assert.equal(m.price, null);
    assert.equal(m.newPerDay, null);
    assert.equal(scoreNiche(m).verdict, "low");
  });
});

describe("nis takvimi verisi", () => {
  test("her sezonun nis bilgisi var; gruplar gecerli; anahtar sozcukler normal ve tekil", () => {
    for (const key of SEASON_KEYS) assert.ok(seasonNiche(key), `${key} icin nis bilgisi yok`);
    assert.equal(SEASON_NICHES.length, SEASON_KEYS.length);
    const all: string[] = [];
    for (const s of SEASON_NICHES) {
      assert.ok(s.niches.length >= 2, s.key);
      assert.ok(s.liveByDays > 0 && s.spanDays > 0);
      for (const g of s.niches) {
        assert.ok((NICHE_GROUPS as readonly string[]).includes(g.group));
        for (const k of g.keywords) {
          const filled = nicheKeyword(k, 2027);
          assert.equal(normalizeKeyword(filled), filled, `normal degil: ${k}`);
          all.push(`${s.key}:${k}`);
        }
      }
    }
    assert.equal(new Set(all).size, all.length, "ayni sezonda tekrar eden anahtar sozcuk");
    for (const g of EVERGREEN_NICHES) for (const k of g.keywords) assert.equal(normalizeKeyword(k), k);
  });
  test("{year} yer tutucusu etkinlik yiliyla dolar", () => {
    assert.equal(nicheKeyword("class of {year} shirt", 2027), "class of 2027 shirt");
    assert.equal(nicheKeyword("{year} goals sweatshirt", null), "goals sweatshirt");
    assert.equal(nicheKeyword("mama shirt", 2027), "mama shirt");
  });
  test("renk adlari marka katalogunda (CC 1717 ve Gildan 5000) birebir var", () => {
    const cc = new Set(CATALOG_STYLES.find((s) => s.key === "cc-1717")!.colors.map((c) => c.name));
    const gd = new Set(CATALOG_STYLES.find((s) => s.key === "gildan-5000")!.colors.map((c) => c.name));
    for (const s of SEASON_NICHES) {
      for (const c of s.colors.cc) assert.ok(cc.has(c), `${s.key}: CC rengi yok: ${c}`);
      for (const c of s.colors.gildan) assert.ok(gd.has(c), `${s.key}: Gildan rengi yok: ${c}`);
    }
  });
  test("yeni sezon tarihleri", () => {
    assert.equal(occurrence("mardiGras", 2027, "2026-11-29").date, "2027-02-09");
    assert.equal(occurrence("mardiGras", 2026, "2026-11-29").date, "2026-02-17");
    assert.equal(occurrence("grandparentsDay", 2026, "2026-11-29").date, "2026-09-13");
    assert.equal(hanukkahStart(2026), "2026-12-05");
    assert.equal(hanukkahStart(2099), "2099-12-10");
    assert.ok(timeline("2026-11-29", 12).some((o) => o.key === "hanukkah" && o.date === "2026-12-05"));
  });
  test("bolum adindan yeni sezon onerisi", () => {
    assert.equal(suggestSeason("Nurse Week", ""), "nursesWeek");
    assert.equal(suggestSeason("Autism Awareness", ""), "autismAwareness");
    assert.equal(suggestSeason("Game Day Football", ""), "gameDay");
    assert.equal(suggestSeason("Fall Vibes", ""), "fallSeason");
    assert.equal(suggestSeason("Halloween", "HAL"), "halloween");
  });
});

describe("son tarihler ve asama", () => {
  const val = seasonNiche("valentines")!;
  test("Sevgililer Gunu 2027: hazirlik, yayinda olma, son siparis ve asamalar", () => {
    const occ = occurrence("valentines", 2027, "2026-11-29");
    const at = (today: string) => nicheDeadlines(occurrence("valentines", 2027, today), val, today);
    const d = nicheDeadlines(occ, val, "2026-11-29");
    assert.equal(d.prepFrom, "2026-12-31");
    assert.equal(d.liveBy, "2027-01-17");
    assert.equal(d.lastOrder, "2027-02-04");
    assert.equal(d.endDate, "2027-02-14");
    assert.equal(d.phase, "upcoming");
    assert.equal(at("2027-01-05").phase, "design");
    assert.equal(at("2027-01-20").phase, "live");
    assert.equal(at("2027-02-10").phase, "lastCall");
    assert.equal(at("2027-02-15").phase, "ended");
    assert.ok(at("2027-01-20").progress > 0.5 && at("2027-01-20").progress < 1);
  });
  test("ay boyu etkinlik: son siparis ay sonuna gore", () => {
    const bc = seasonNiche("breastCancer")!;
    const d = nicheDeadlines(occurrence("breastCancer", 2027, "2027-09-01"), bc, "2027-09-01");
    assert.equal(d.endDate, "2027-10-31");
    assert.equal(d.lastOrder, "2027-10-21");
    assert.equal(d.phase, "design");
  });
  test("aciliyet: tasarim asamasi canlidan once, yakin olan once", () => {
    const a = { phase: "design", daysToLiveBy: 5, daysToLastOrder: 30 } as Parameters<typeof urgencyRank>[0];
    const b = { phase: "design", daysToLiveBy: 12, daysToLastOrder: 40 } as Parameters<typeof urgencyRank>[0];
    const c = { phase: "live", daysToLiveBy: -3, daysToLastOrder: 2 } as Parameters<typeof urgencyRank>[0];
    assert.deepEqual([c, b, a].sort((x, y) => urgencyRank(x) - urgencyRank(y)), [a, b, c]);
    assert.equal(urgencyRank({ phase: "ended" } as Parameters<typeof urgencyRank>[0]), Number.POSITIVE_INFINITY);
  });
});

describe("takvim gorunumu", () => {
  test("suzgec, simdi listesi ve 12 aylik izgara", async () => {
    const { buildEntries, filterEntries, monthGrid, nowList, parseCalendarFilter } = await import("./calendar-view");
    const today = "2026-11-29";
    const entries = buildEntries(timeline(today, 12).map((occ) => ({ occ })), today);
    assert.equal(entries.length, timeline(today, 12).length);
    assert.deepEqual(parseCalendarFilter({ cat: "awareness", active: "1" }), { cat: "awareness", active: true });
    assert.deepEqual(parseCalendarFilter({ cat: "x" }), { cat: "all", active: false });
    const aw = filterEntries(entries, { cat: "awareness", active: false });
    assert.ok(aw.length > 0 && aw.every((e) => e.info.category === "awareness"));
    const now = nowList(entries);
    assert.ok(now.some((e) => e.occ.key === "christmas"));
    assert.ok(now.every((e) => e.deadlines.phase === "design" || e.deadlines.phase === "live"));
    const grid = monthGrid(entries, today);
    assert.equal(grid.length, 12);
    assert.equal(grid[0].month, "2026-11");
    assert.equal(grid[2].month, "2027-01");
    assert.ok(grid[1].items.some((x) => x.key === "christmas"));
  });
});
