import test from "node:test";
import assert from "node:assert/strict";
import { buildModelMeta, lowerFirst } from "./models";

test("buildModelMeta: iliskiler gizlenir, pk/zorunluluk PRAGMA'dan gelir", () => {
  const m = buildModelMeta(
    "Sku",
    {
      fields: [
        { name: "id", kind: "scalar", type: "String" },
        { name: "sectionId", kind: "scalar", type: "String" },
        { name: "section", kind: "object", type: "Section" },
        { name: "notes", kind: "scalar", type: "String" },
        { name: "updatedAt", kind: "scalar", type: "DateTime" },
      ],
    },
    [
      { name: "id", notnull: 1, pk: 1 },
      { name: "sectionId", notnull: 1, pk: 0 },
      { name: "notes", notnull: 0, pk: 0 },
      { name: "updatedAt", notnull: 1, pk: 0 },
    ],
  );
  assert.deepEqual(
    m.fields.map((f) => f.name),
    ["id", "sectionId", "notes", "updatedAt"],
  );
  assert.equal(m.pk, "id");
  assert.equal(m.fields[2].isRequired, false);
  assert.equal(m.fields[1].isRequired, true);
  assert.equal(m.fields[3].isUpdatedAt, true);
});

test("buildModelMeta: bilesik anahtar -> pk null", () => {
  const m = buildModelMeta(
    "X",
    {
      fields: [
        { name: "a", kind: "scalar", type: "String" },
        { name: "b", kind: "scalar", type: "String" },
      ],
    },
    [
      { name: "a", notnull: 1, pk: 1 },
      { name: "b", notnull: 1, pk: 2 },
    ],
  );
  assert.equal(m.pk, null);
});

test("lowerFirst", () => {
  assert.equal(lowerFirst("GeneratedMockup"), "generatedMockup");
});
