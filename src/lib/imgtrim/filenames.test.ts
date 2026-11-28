// Calistirma: npx --yes tsx@4.20.6 --test src/lib/imgtrim/filenames.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { baseNameOf, trimFileName, uniqueNames } from "./filenames";

test("cikti adi: _kirp.png eklenir, uzanti atilir, sorunlu karakter silinir", () => {
  assert.equal(trimFileName("CHR-0001 - 1.jpg"), "CHR-0001 - 1_kirp.png");
  assert.equal(trimFileName("C:\\a\\b/c:d?.webp"), "cd_kirp.png");
  assert.equal(baseNameOf(""), "tasarim");
  assert.equal(baseNameOf("..."), "tasarim");
});

test("ZIP adlari benzersiz", () => {
  assert.deepEqual(uniqueNames(["a_kirp.png", "A_kirp.png", "b_kirp.png"]), ["a_kirp.png", "A_kirp (2).png", "b_kirp.png"]);
});
