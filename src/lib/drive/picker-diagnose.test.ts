import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPickerShape, classifyKeyProbe, googleErrorReason } from "./picker-diagnose";

const KEY = "AIza" + "x".repeat(35);

test("checkPickerShape: dogru degerler", () => {
  const r = checkPickerShape({ apiKey: KEY, projectNumber: "123456", clientId: "123456-abc.apps.googleusercontent.com" });
  assert.ok(r.every((l) => l.level === "ok"));
  assert.equal(r.length, 3);
});

test("checkPickerShape: client id / secret / kisa anahtar", () => {
  assert.match(checkPickerShape({ apiKey: "1-a.apps.googleusercontent.com", projectNumber: "1" })[0].text, /Client ID/);
  assert.match(checkPickerShape({ apiKey: "GOCSPX-abc", projectNumber: "1" })[0].text, /client secret/);
  assert.equal(checkPickerShape({ apiKey: "AIzaShort", projectNumber: "1" })[0].level, "error");
});

test("checkPickerShape: proje kimligi ve uyusmazlik", () => {
  assert.equal(checkPickerShape({ apiKey: KEY, projectNumber: "my-proj" })[1].level, "error");
  const r = checkPickerShape({ apiKey: KEY, projectNumber: "111", clientId: "222-x.apps.googleusercontent.com" });
  assert.equal(r[2].level, "error");
  assert.match(r[2].text, /222/);
});

test("checkPickerShape: anahtar metni sonuca yazilmaz", () => {
  const r = checkPickerShape({ apiKey: KEY, projectNumber: "1" });
  assert.ok(r.every((l) => !l.text.includes(KEY)));
});

test("googleErrorReason + classifyKeyProbe", () => {
  const body = (reason: string) => ({ error: { details: [{ "@type": "x", reason }] } });
  assert.equal(googleErrorReason(body("API_KEY_INVALID")), "API_KEY_INVALID");
  assert.equal(classifyKeyProbe(400, body("API_KEY_INVALID"), "https://a").level, "error");
  assert.match(classifyKeyProbe(403, body("API_KEY_HTTP_REFERRER_BLOCKED"), "https://a.app").text, /https:\/\/a\.app\/\*/);
  assert.equal(classifyKeyProbe(403, body("API_KEY_SERVICE_BLOCKED"), "o").level, "ok");
  assert.equal(classifyKeyProbe(401, { error: { errors: [{ reason: "required" }] } }, "o").level, "ok");
  assert.equal(classifyKeyProbe(500, null, "o").level, "warn");
});

test("keyConsumerProject + compareKeyProject", async () => {
  const { keyConsumerProject, compareKeyProject } = await import("./picker-diagnose");
  const body = { error: { details: [{ reason: "API_KEY_SERVICE_BLOCKED", metadata: { consumer: "projects/555", service: "drive.googleapis.com" } }] } };
  assert.equal(keyConsumerProject(body), "555");
  assert.equal(keyConsumerProject({ error: { details: [{ reason: "API_KEY_INVALID" }] } }), null);
  assert.equal(compareKeyProject("555", "555").level, "ok");
  assert.equal(compareKeyProject("555", "777").level, "error");
  assert.equal(compareKeyProject(null, "777").level, "warn");
});
