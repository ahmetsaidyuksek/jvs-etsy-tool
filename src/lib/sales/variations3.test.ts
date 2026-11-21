import assert from "node:assert/strict";
import { test } from "node:test";
import { breakdown, dimensionKey, parseDimension, variationNames, type SaleLine, type SaleOrder } from "./aggregate";
import { parseVariations } from "./parse";

test("3 varyasyon: renk/beden/3. varyasyon ayrı okunur, kişiselleştirme karışmaz", () => {
  const p = parseVariations(
    [
      { formatted_name: "Size", formatted_value: "M" },
      { formatted_name: "Color", formatted_value: "Black" },
      { formatted_name: "Style", formatted_value: "Hoodie" },
      { formatted_name: "Personalization", formatted_value: "Ann" },
    ] as never,
    { sizeName: "Size", colorName: "Color", otherNames: ["Style"] },
  );
  assert.equal(p.size, "M");
  assert.equal(p.color, "Black");
  assert.deepEqual(p.named.map((n) => n.name), ["Size", "Color", "Style"]);
  assert.equal(p.personalization, "Ann");
});

const line = (variations: SaleLine["variations"], color: string | null = null): SaleLine => ({
  transactionId: "t",
  quantity: 2,
  priceCents: 1000,
  sku: "A-0001",
  skuCode: "A-0001",
  designNumber: null,
  sectionName: null,
  profileName: null,
  color,
  size: null,
  variations,
  unitCostCents: null,
});

test("herhangi bir varyasyon adına göre kırılım; renk/beden eskisi gibi", () => {
  const orders: SaleOrder[] = [
    { receiptId: "1", at: 0, shippingCents: 0, discountCents: 0, lines: [line([{ name: "Style", value: "Hoodie" }], "Black"), line([{ name: "style", value: "Tee" }])] },
    { receiptId: "2", at: 0, shippingCents: 0, discountCents: 0, lines: [line([{ name: "Style", value: "Hoodie" }])] },
  ];
  assert.equal(parseDimension("var:Style"), "var:Style");
  assert.equal(parseDimension("x"), "sku");
  assert.deepEqual(breakdown(orders, "var:Style").map((r) => [r.key, r.quantity]), [["Hoodie", 4], ["Tee", 2]]);
  assert.equal(dimensionKey(orders[0].lines[0], "color"), "Black");
  assert.equal(dimensionKey(orders[0].lines[0], "var:Nope"), "Bilinmiyor");
  assert.deepEqual(variationNames(orders), ["Style"]);
});
