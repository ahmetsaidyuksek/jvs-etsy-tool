import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import { featureFolderKey, isFeatureFolderKind, parseFeatureFolder } from "./feature-folders-core";

test("legacy folder settings parse safely for backup exclusion", () => {
  assert.equal(featureFolderKey("profiles"), "drive_folder_profiles");
  assert.ok(isFeatureFolderKind("mockupLibrary"));
  assert.ok(!isFeatureFolderKind("designs"));
  assert.deepEqual(parseFeatureFolder('{"id":"1AbC_def-123","name":" Profiller 2026 "}'), { id: "1AbC_def-123", name: "Profiller 2026" });
  assert.deepEqual(parseFeatureFolder('{"id":"1AbC_def-123"}'), { id: "1AbC_def-123", name: "1AbC_def-123" });
  assert.equal(parseFeatureFolder('{"id":"../x"}'), null);
  assert.equal(parseFeatureFolder("not json"), null);
  assert.equal(parseFeatureFolder(null), null);
});


test("Drive uses stable English area names and fixed upload destinations", async()=>{
  const { SHOP_ROOT, SHARED_ROOT, DESIGNS_FOLDER_NAME, FEATURE_DEFAULT_NAMES } = await import("./feature-folders");
  assert.equal(SHOP_ROOT,"Shops");
  assert.equal(SHARED_ROOT,"Shared Library");
  assert.equal(DESIGNS_FOLDER_NAME,"Designs");
  assert.deepEqual(FEATURE_DEFAULT_NAMES,{
    profiles:"Profiles",mockupLibrary:"Mockups",catalog:"Catalog Images",backups:"Backups",
  });
});
