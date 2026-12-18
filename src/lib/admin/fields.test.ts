import test from "node:test";
import assert from "node:assert/strict";
import {
  coerceValue,
  describePrismaError,
  displayValue,
  inputKindFor,
  isSensitiveField,
  toDatetimeLocal,
  truncate,
  type FieldMeta,
} from "./fields";

const f = (over: Partial<FieldMeta>): FieldMeta => ({
  name: "x",
  type: "String",
  isRequired: true,
  isId: false,
  isUpdatedAt: false,
  ...over,
});

test("inputKindFor", () => {
  assert.equal(inputKindFor(f({})), "text");
  assert.equal(inputKindFor(f({ type: "Int" })), "number");
  assert.equal(inputKindFor(f({ type: "Float" })), "number");
  assert.equal(inputKindFor(f({ type: "Boolean" })), "checkbox");
  assert.equal(inputKindFor(f({ type: "DateTime" })), "datetime");
  assert.equal(inputKindFor(f({ type: "Json" })), "json");
  assert.equal(inputKindFor(f({ type: "Bytes" })), "readonly");
  assert.equal(inputKindFor(f({ isId: true })), "readonly");
  assert.equal(
    inputKindFor(f({ type: "DateTime", isUpdatedAt: true })),
    "readonly",
  );
});

test("coerce: NULL", () => {
  assert.deepEqual(coerceValue(f({ isRequired: false }), "a", true), {
    ok: true,
    value: null,
  });
  assert.equal(coerceValue(f({}), "", true).ok, false);
});

test("coerce: sayilar", () => {
  assert.deepEqual(coerceValue(f({ type: "Int" }), " 42 ", false), {
    ok: true,
    value: 42,
  });
  assert.equal(coerceValue(f({ type: "Int" }), "4.5", false).ok, false);
  assert.equal(coerceValue(f({ type: "Int" }), "", false).ok, false);
  assert.deepEqual(
    coerceValue(f({ type: "Int", isRequired: false }), "", false),
    { ok: true, value: null },
  );
  assert.deepEqual(coerceValue(f({ type: "Float" }), "1.25", false), {
    ok: true,
    value: 1.25,
  });
  assert.equal(coerceValue(f({ type: "Float" }), "abc", false).ok, false);
});

test("coerce: boolean, string", () => {
  assert.deepEqual(coerceValue(f({ type: "Boolean" }), "true", false), {
    ok: true,
    value: true,
  });
  assert.deepEqual(coerceValue(f({ type: "Boolean" }), "false", false), {
    ok: true,
    value: false,
  });
  assert.equal(coerceValue(f({ type: "Boolean" }), "x", false).ok, false);
  assert.deepEqual(coerceValue(f({}), "", false), { ok: true, value: "" });
});

test("coerce: tarih UTC", () => {
  const r = coerceValue(f({ type: "DateTime" }), "2026-03-04T05:06", false);
  assert.ok(
    r.ok && (r.value as Date).toISOString() === "2026-03-04T05:06:00.000Z",
  );
  assert.equal(coerceValue(f({ type: "DateTime" }), "dun", false).ok, false);
  assert.equal(
    coerceValue(f({ type: "DateTime" }), "2026-13-45T99:00", false).ok,
    false,
  );
  assert.equal(
    toDatetimeLocal(new Date("2026-03-04T05:06:07Z")),
    "2026-03-04T05:06:07",
  );
  assert.equal(toDatetimeLocal(null), "");
});

test("coerce: json", () => {
  assert.deepEqual(coerceValue(f({ type: "Json" }), '{"a":1}', false), {
    ok: true,
    value: { a: 1 },
  });
  assert.equal(coerceValue(f({ type: "Json" }), "{bozuk", false).ok, false);
});

test("maskeleme", () => {
  assert.equal(isSensitiveField("accessToken"), true);
  assert.equal(isSensitiveField("refreshToken"), true);
  assert.equal(isSensitiveField("clientSecret"), true);
  assert.equal(isSensitiveField("title"), false);
  assert.equal(
    isSensitiveField("value", { key: "etsy_api_key", value: "x" }),
    true,
  );
  assert.equal(isSensitiveField("value", { key: "theme", value: "x" }), false);
  assert.equal(isSensitiveField("value"), false);
});

test("displayValue / truncate", () => {
  assert.equal(displayValue(null), null);
  assert.equal(
    displayValue(new Date("2026-01-01T00:00:00Z")),
    "2026-01-01T00:00:00.000Z",
  );
  assert.equal(displayValue({ a: 1 }), '{"a":1}');
  assert.equal(displayValue(false), "false");
  assert.deepEqual(truncate("abc", 5), { text: "abc", cut: false });
  assert.deepEqual(truncate("abcdefgh", 5), { text: "abcde…", cut: true });
});

test("describePrismaError", () => {
  assert.match(describePrismaError({ code: "P2003" }), /linked.*records/);
  assert.match(describePrismaError({ code: "P2002" }), /already has this value/);
  assert.match(
    describePrismaError(new Error("FOREIGN KEY constraint failed")),
    /linked.*records/,
  );
  assert.match(describePrismaError(new Error("boom")), /boom/);
});

import { initialFormValue } from "./fields";

test("initialFormValue", () => {
  assert.deepEqual(initialFormValue(f({}), null), { isNull: true, text: "" });
  assert.deepEqual(initialFormValue(f({ type: "Boolean" }), false), {
    isNull: false,
    text: "false",
  });
  assert.deepEqual(
    initialFormValue(f({ type: "DateTime" }), new Date("2026-01-02T03:04:05.678Z")),
    { isNull: false, text: "2026-01-02T03:04:05" },
  );
  assert.deepEqual(initialFormValue(f({ type: "Int" }), 7), {
    isNull: false,
    text: "7",
  });
});
