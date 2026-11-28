// Calistirma: npx --yes tsx@4.20.6 --test src/lib/bgclean/filenames.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { baseNameOf, cleanFileName, uniqueNames } from "./filenames";

test("cikti adi: _temiz.png eklenir, uzanti atilir, sorunlu karakter silinir", () => {
  assert.equal(cleanFileName("CHR-0001 - 1.jpg"), "CHR-0001 - 1_temiz.png");
  assert.equal(cleanFileName("C:\\a\\b/c:d?.webp"), "cd_temiz.png");
  assert.equal(baseNameOf(""), "tasarim");
  assert.equal(baseNameOf("..."), "tasarim");
});

test("ZIP adlari benzersiz", () => {
  assert.deepEqual(uniqueNames(["a_temiz.png", "A_temiz.png", "b_temiz.png"]), ["a_temiz.png", "A_temiz (2).png", "b_temiz.png"]);
});
