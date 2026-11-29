import { test } from "node:test";
import assert from "node:assert/strict";
import { featureFolderKey, isFeatureFolderKind, parseFeatureFolder } from "./feature-folders-core";

test("feature folder settings parse safely", () => {
  assert.equal(featureFolderKey("profiles"), "drive_folder_profiles");
  assert.ok(isFeatureFolderKind("mockupLibrary"));
  assert.ok(!isFeatureFolderKind("designs"));
  assert.deepEqual(parseFeatureFolder('{"id":"1AbC_def-123","name":" Profiller 2026 "}'), { id: "1AbC_def-123", name: "Profiller 2026" });
  assert.deepEqual(parseFeatureFolder('{"id":"1AbC_def-123"}'), { id: "1AbC_def-123", name: "1AbC_def-123" });
  assert.equal(parseFeatureFolder('{"id":"../x"}'), null);
  assert.equal(parseFeatureFolder("not json"), null);
  assert.equal(parseFeatureFolder(null), null);
});
