// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/ledger/ledger.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { EtsyLedgerEntryRaw } from "@/lib/etsy/types";
import { ledgerCovers, lastMonths, monthKey, monthRangeMs, monthlyTable, netOf, realFeesCents, totalsByCategory, type LedgerRow } from "./aggregate";
import { classifyEntry, groupTuples, heuristicCategory, normalizeDescription, parseOverrides, tupleKey, withOverride } from "./classify";
import { chunkWindows, ledgerSyncStart, parseLedgerEntry } from "./parse";

const tup = (ledgerType: string, referenceType = "", description = "") => ({ ledgerType, referenceType, description });

describe("siniflandirma sezgisi", () => {
  test("anahtar kelimeler kategorilere eslenir", () => {
    assert.equal(heuristicCategory(tup("PAYMENT", "PAYMENT", "Payment for order")), "sale");
    assert.equal(heuristicCategory(tup("fee", "listing", "Listing fee")), "etsy_fee");
    assert.equal(heuristicCategory(tup("", "", "Transaction fee: Shipping")), "etsy_fee");
    assert.equal(heuristicCategory(tup("", "", "Payment processing fee")), "etsy_fee");
    assert.equal(heuristicCategory(tup("", "", "Offsite Ads fee")), "marketing");
    assert.equal(heuristicCategory(tup("", "", "Etsy Ads")), "marketing");
    assert.equal(heuristicCategory(tup("", "", "Prolist budget")), "marketing");
    assert.equal(heuristicCategory(tup("", "shipping_label", "")), "shipping_label");
    assert.equal(heuristicCategory(tup("", "", "USPS postage")), "shipping_label");
    assert.equal(heuristicCategory(tup("", "", "VAT on fees")), "tax");
    assert.equal(heuristicCategory(tup("", "", "Sales tax")), "tax");
    assert.equal(heuristicCategory(tup("DISBURSE", "", "")), "payout");
    assert.equal(heuristicCategory(tup("", "", "Deposit to bank")), "payout");
    assert.equal(heuristicCategory(tup("", "", "Refund to buyer")), "refund");
    assert.equal(heuristicCategory(tup("misc", "", "something unknown")), "other");
  });

  test("reklam yalnizca acikca eslesince: kelime icinde gecen ad reklam sayilmaz", () => {
    assert.equal(heuristicCategory(tup("", "", "Upload adjustment")), "other");
    assert.equal(heuristicCategory(tup("", "", "Bad debt")), "other");
    assert.equal(heuristicCategory(tup("", "", "Etsy ad")), "marketing");
  });

  test("buyuk/kucuk harf fark etmez", () => {
    assert.equal(heuristicCategory(tup("DISBURSE")), heuristicCategory(tup("disburse")));
  });
});

describe("ezmeler (Setting ledger_type_map)", () => {
  test("anahtar normalize: rakamlar #, kucuk harf, bosluk", () => {
    assert.equal(normalizeDescription("Payment for Order  #1234567 ($12.50)"), "payment for order ## ($#)");
    assert.equal(tupleKey(tup("PAYMENT", "Order", "Order 55")), "payment|order|order #");
    assert.equal(tupleKey(tup("PAYMENT", "Order", "Order 9876")), tupleKey(tup("payment", "order", "order 1")));
  });

  test("ezme sezgiyi yener; null ezmeyi kaldirir", () => {
    const t = tup("weird", "ref", "Mystery 77");
    assert.equal(classifyEntry(t, {}), "other");
    let o = withOverride({}, tupleKey(t), "marketing");
    assert.equal(classifyEntry(t, o), "marketing");
    assert.equal(classifyEntry(tup("weird", "ref", "Mystery 99"), o), "marketing"); // ayni normalize anahtar
    o = withOverride(o, tupleKey(t), null);
    assert.equal(classifyEntry(t, o), "other");
  });

  test("parseOverrides gecersiz JSON ve gecersiz kategorileri yok sayar", () => {
    assert.deepEqual(parseOverrides(null), {});
    assert.deepEqual(parseOverrides("not json"), {});
    assert.deepEqual(parseOverrides("[1,2]"), {});
    assert.deepEqual(parseOverrides(JSON.stringify({ "a|b|c": "sale", "x|y|z": "bogus" })), { "a|b|c": "sale" });
  });

  test("groupTuples normalize anahtarla birlestirir ve sayilari/toplamlari ekler", () => {
    const g = groupTuples([
      { ledgerType: "PAYMENT", referenceType: "order", description: "Order 1", count: 2, sumCents: 500 },
      { ledgerType: "PAYMENT", referenceType: "order", description: "Order 2", count: 3, sumCents: 700 },
      { ledgerType: "fee", referenceType: "", description: "Listing fee", count: 10, sumCents: -200 },
    ]);
    assert.equal(g.length, 2);
    assert.equal(g[0].key, "fee||listing fee");
    assert.equal(g[1].count, 5);
    assert.equal(g[1].sumCents, 1200);
  });
});

const row = (iso: string, amountCents: number, description: string, ledgerType = ""): LedgerRow => ({ createdAt: new Date(iso), amountCents, ledgerType, referenceType: "", description });

describe("aylik toplama", () => {
  const rows: LedgerRow[] = [
    row("2026-10-05T10:00:00Z", 2000, "Payment for order 1"),
    row("2026-10-05T10:01:00Z", -130, "Transaction fee"),
    row("2026-10-06T10:00:00Z", -300, "Offsite Ads fee"),
    row("2026-10-07T10:00:00Z", -2000, "Refund"),
    row("2026-10-08T10:00:00Z", -500, "Shipping label"),
    row("2026-10-09T10:00:00Z", -1000, "Deposit", "DISBURSE"),
    row("2026-11-02T10:00:00Z", 1000, "Payment for order 2"),
    row("2026-11-02T10:00:00Z", -70, "Listing fee"),
  ];

  test("kategori toplamlari ve net (para cekme haric)", () => {
    const t = totalsByCategory(rows.slice(0, 6), {});
    assert.equal(t.sale, 2000);
    assert.equal(t.etsy_fee, -130);
    assert.equal(t.marketing, -300);
    assert.equal(t.refund, -2000);
    assert.equal(t.shipping_label, -500);
    assert.equal(t.payout, -1000);
    assert.equal(netOf(t), 2000 - 130 - 300 - 2000 - 500);
    assert.equal(realFeesCents(t), 430);
  });

  test("monthlyTable: aylar sirali, bos ay sifir, ezme uygulanir", () => {
    const months = lastMonths("2026-11", 3);
    assert.deepEqual(months, ["2026-09", "2026-10", "2026-11"]);
    const tbl = monthlyTable(rows, {}, months);
    assert.equal(tbl[0].net, 0);
    assert.equal(tbl[1].totals.sale, 2000);
    assert.equal(tbl[2].totals.sale, 1000);
    assert.equal(tbl[2].net, 1000 - 70);
    const o = withOverride({}, tupleKey(tup("", "", "Listing fee")), "tax");
    assert.equal(monthlyTable(rows, o, months)[2].totals.tax, -70);
  });

  test("ay siniri Europe/Istanbul: 31 Ekim 22:30 UTC Kasim ayina girer", () => {
    assert.equal(monthKey(new Date("2026-10-31T22:30:00Z")), "2026-11");
    assert.equal(monthKey(new Date("2026-10-31T20:59:00Z")), "2026-10");
    const { fromMs, toMs } = monthRangeMs("2026-11");
    assert.equal(new Date(fromMs).toISOString(), "2026-10-31T21:00:00.000Z");
    assert.equal(new Date(toMs).toISOString(), "2026-11-30T21:00:00.000Z");
  });

  test("lastMonths yil sinirini asar", () => {
    assert.deepEqual(lastMonths("2026-02", 3), ["2025-12", "2026-01", "2026-02"]);
    assert.equal(lastMonths("2026-11", 12).length, 12);
  });
});

describe("ledgerCovers", () => {
  const D = 86_400_000;
  const now = Date.parse("2026-11-20T00:00:00Z");
  const from = Date.parse("2026-11-01T00:00:00Z");
  const to = Date.parse("2026-12-01T00:00:00Z");
  test("kapsiyor: ilk kayit donem basindan once, son kayit yakin", () => {
    assert.equal(ledgerCovers({ firstMs: from - 30 * D, lastMs: now - D, fromMs: from, toMs: to, nowMs: now }), true);
  });
  test("ilk kayit donem basindan cok sonra -> kapsamaz", () => {
    assert.equal(ledgerCovers({ firstMs: from + 10 * D, lastMs: now, fromMs: from, toMs: to, nowMs: now }), false);
  });
  test("son kayit cok eski -> kapsamaz; kayit yoksa kapsamaz", () => {
    assert.equal(ledgerCovers({ firstMs: from - D, lastMs: now - 10 * D, fromMs: from, toMs: to, nowMs: now }), false);
    assert.equal(ledgerCovers({ firstMs: null, lastMs: null, fromMs: from, toMs: to, nowMs: now }), false);
  });
});

describe("parseLedgerEntry ve pencereler", () => {
  const sample: EtsyLedgerEntryRaw = {
    entry_id: 123456789012,
    ledger_id: 55,
    sequence_number: 3,
    amount: -130,
    currency: "usd",
    description: "Transaction fee: Tee",
    balance: 4521,
    create_date: 1_790_000_000,
    created_timestamp: 1_790_000_000,
    ledger_type: "FEE",
    reference_type: "transaction",
    reference_id: "98765",
    parent_entry_id: null,
    payment_adjustments: [],
  };

  test("alanlar dogru okunur (isaretli tutar, bakiye, para birimi buyuk harf)", () => {
    const p = parseLedgerEntry(sample)!;
    assert.equal(p.entryId, "123456789012");
    assert.equal(p.amountCents, -130);
    assert.equal(p.balanceCents, 4521);
    assert.equal(p.currency, "USD");
    assert.equal(p.ledgerType, "FEE");
    assert.equal(p.referenceType, "transaction");
    assert.equal(p.referenceId, "98765");
    assert.equal(p.createdAt.getTime(), 1_790_000_000_000);
  });

  test("create_date yedegi; referans/bakiye null; eksik zorunlu alan -> null", () => {
    const p = parseLedgerEntry({ ...sample, created_timestamp: undefined, reference_id: null, balance: null })!;
    assert.equal(p.createdAt.getTime(), 1_790_000_000_000);
    assert.equal(p.referenceId, null);
    assert.equal(p.balanceCents, null);
    assert.equal(parseLedgerEntry({ ...sample, entry_id: "" }), null);
    assert.equal(parseLedgerEntry({ ...sample, amount: Number.NaN }), null);
    assert.equal(parseLedgerEntry({ ...sample, created_timestamp: undefined, create_date: undefined }), null);
  });

  test("chunkWindows 30 gunluk, bosluksuz, eskiden yeniye", () => {
    const day = 86_400;
    const w = chunkWindows(1000, 1000 + 65 * day);
    assert.equal(w.length, 3);
    assert.equal(w[0].minCreated, 1000);
    assert.equal(w[0].maxCreated, 1000 + 30 * day - 1);
    assert.equal(w[1].minCreated, w[0].maxCreated + 1);
    assert.equal(w[2].maxCreated, 1000 + 65 * day);
    assert.equal(chunkWindows(500, 400).length, 0);
  });

  test("ledgerSyncStart: ilk senkron 365 gun; sonrakiler son kayit - 1 gun", () => {
    const now = Date.parse("2026-11-20T00:00:00Z");
    assert.equal(ledgerSyncStart(null, now), Math.floor(now / 1000) - 365 * 86_400);
    const last = new Date("2026-11-10T00:00:00Z");
    assert.equal(ledgerSyncStart(last, now), Math.floor(last.getTime() / 1000) - 86_400);
    assert.equal(ledgerSyncStart(new Date("2020-01-01T00:00:00Z"), now), Math.floor(now / 1000) - 365 * 86_400);
  });
});
