// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/uploads/import-plan.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultImportRows, parseDesignFileName, resolveNumbering } from "./import-plan";
import { DESIGN_ROLES } from "@/lib/design-roles";
import { designFileName, type DesignRole } from "./naming";

describe("Picker ad cozumleme", () => {
  test("kurala uyan adlar tanınır (on / arka / kol, buyuk-kucuk harf duyarsiz)", () => {
    assert.deepEqual(parseDesignFileName("CHR-0001 - 3.png", "CHR-0001"), { designNumber: 3, role: "front", recognized: true });
    assert.deepEqual(parseDesignFileName("CHR-0001 - 2 - arka.PNG", "CHR-0001"), { designNumber: 2, role: "back", recognized: true });
    assert.deepEqual(parseDesignFileName("chr-0001 - 1 - kol.jpg", "CHR-0001"), { designNumber: 1, role: "sleeve", recognized: true });
  });

  test("yeni yerlesim ekleri geri cozulur (tum roller disa-ice tutarli)", () => {
    for (const r of DESIGN_ROLES) {
      const name = designFileName("CHR-0001", 4, r, "png");
      assert.deepEqual(parseDesignFileName(name.toUpperCase().replace(".PNG", ".png"), "CHR-0001"), { designNumber: 4, role: r, recognized: true }, name);
    }
    assert.equal(parseDesignFileName("CHR-0001 - 2 - sol kol ic.png", "CHR-0001").role, "sleeve_left_inner");
    assert.equal(parseDesignFileName("CHR-0001 - 2 - sol   kol.png", "CHR-0001").role, "sleeve_left_outer");
  });

  test("baska SKU kodu / bilinmeyen ad -> tanimsiz; rol belirteci yine denenir", () => {
    assert.equal(parseDesignFileName("CHR-0002 - 1.png", "CHR-0001").recognized, false);
    const u = parseDesignFileName("kedi_back.png", "CHR-0001");
    assert.deepEqual(u, { designNumber: null, role: "back", recognized: false });
    assert.equal(parseDesignFileName("IMG_001.png", "CHR-0001").role, "front");
  });

  test("defaultImportRows her dosya icin satir uretir", () => {
    const rows = defaultImportRows([{ id: "x", name: "CHR-0001 - 4.png", mimeType: "image/png" }, { id: "y", name: "foto.png", mimeType: "image/png" }], "CHR-0001");
    assert.equal(rows[0].designNumber, 4);
    assert.equal(rows[1].designNumber, null);
  });
});

describe("numara/rol esleme", () => {
  const ex = new Map<number, Set<DesignRole>>([
    [1, new Set<DesignRole>(["front"])],
    [2, new Set<DesignRole>(["front"])],
  ]);

  test("yeni numaralar bitisik yeniden atanir; var olana arka dosya eklenebilir", () => {
    const r = resolveNumbering(
      [
        { designNumber: 2, role: "back" },
        { designNumber: 7, role: "front" },
        { designNumber: 7, role: "back" },
        { designNumber: 9, role: "front" },
      ],
      ex,
    );
    assert.ok(r.ok);
    assert.deepEqual(r.finalNumbers, [2, 3, 3, 4]);
    assert.deepEqual(r.newNumbers, [3, 4]);
  });

  test("numarasiz, yinelenen rol, dolu rol, onsuz yeni tasarim ve limit reddedilir", () => {
    assert.equal(resolveNumbering([{ designNumber: null, role: "front" }], ex).ok, false);
    assert.equal(resolveNumbering([{ designNumber: 5, role: "front" }, { designNumber: 5, role: "front" }], ex).ok, false);
    assert.equal(resolveNumbering([{ designNumber: 1, role: "front" }], ex).ok, false);
    const noFront = resolveNumbering([{ designNumber: 5, role: "back" }], ex);
    assert.equal(noFront.ok, false);
    const many = Array.from({ length: 30 }, (_, i) => ({ designNumber: 100 + i, role: "front" as DesignRole }));
    assert.equal(resolveNumbering(many, ex).ok, false);
    assert.equal(resolveNumbering([], ex).ok, false);
  });
});
