import assert from "node:assert/strict";
import { test } from "node:test";
import { createScratchDb, applyMigrations } from "../../test-support/scratch-db";

test("adding subcategories preserves existing model, brand, category and assignment", async () => {
  const scratch = await createScratchDb({ upTo: "20270102000000_design_person" });
  const db = scratch.client;
  try {
    await db.execute("INSERT INTO CatalogCategory(id,name,taxonomyId) VALUES ('legacy-category','Clothing',17)");
    await db.execute("INSERT INTO CatalogBrand(id,categoryId,name) VALUES ('legacy-brand','legacy-category','Comfort Colors')");
    await db.execute("INSERT INTO CatalogModel(id,brandId,code,name,taxonomyId,updatedAt) VALUES ('legacy-model','legacy-brand','1717','Legacy Tee',18,CURRENT_TIMESTAMP)");
    const before = (await db.execute("SELECT id,brandId,code,name,taxonomyId FROM CatalogModel")).rows[0];
    await applyMigrations(db, ["20270103000000_catalog_subcategories"]);
    assert.deepEqual((await db.execute("SELECT id,brandId,code,name,taxonomyId FROM CatalogModel")).rows[0], before);
    assert.equal((await db.execute("SELECT subcategoryId FROM CatalogModel")).rows[0].subcategoryId, null);
    await db.execute("INSERT INTO CatalogSubcategory(id,categoryId,name) VALUES ('new-sub','legacy-category','Adult')");
    await db.execute("UPDATE CatalogModel SET subcategoryId='new-sub' WHERE id='legacy-model'");
    await db.execute("DELETE FROM CatalogSubcategory WHERE id='new-sub'");
    assert.equal((await db.execute("SELECT subcategoryId FROM CatalogModel WHERE id='legacy-model'")).rows[0].subcategoryId, null);
    assert.deepEqual((await db.execute("SELECT id,brandId,code,name,taxonomyId FROM CatalogModel")).rows[0], before);
  } finally { scratch.cleanup(); }
});

test("brand membership migration backfills model placements without replacing records", async () => {
  const scratch = await createScratchDb({ upTo: "20270103000000_catalog_subcategories" });
  const db = scratch.client;
  try {
    await db.execute("INSERT INTO CatalogCategory(id,name,taxonomyId) VALUES ('cat','Clothing',1)");
    await db.execute("INSERT INTO CatalogSubcategory(id,categoryId,name,taxonomyId) VALUES ('sub','cat','T-shirts',2)");
    await db.execute("INSERT INTO CatalogBrand(id,categoryId,name) VALUES ('brand','cat','Comfort Colors')");
    await db.execute("INSERT INTO CatalogModel(id,brandId,subcategoryId,name,updatedAt) VALUES ('model','brand','sub','1717',CURRENT_TIMESTAMP)");
    await applyMigrations(db, ["20270104000000_subcategory_brands"]);
    const links = (await db.execute("SELECT subcategoryId,brandId FROM CatalogSubcategoryBrand")).rows;
    assert.equal(links.length, 1);
    assert.equal(links[0].subcategoryId, "sub");
    assert.equal(links[0].brandId, "brand");
    assert.equal((await db.execute("SELECT id FROM CatalogModel")).rows[0].id, "model");
  } finally { scratch.cleanup(); }
});

test("independent brand migration shares identity across roots without changing model relationships", async()=>{
  const scratch=await createScratchDb({upTo:"20270104000000_subcategory_brands"});
  const db=scratch.client;
  try{
    await db.executeMultiple("INSERT INTO CatalogCategory(id,name) VALUES('a','Clothing'),('b','Home'); INSERT INTO CatalogBrand(id,categoryId,name) VALUES('b1','a','Gildan'),('b2','b','gildan'),('u','b','Unbranded'); INSERT INTO CatalogModel(id,brandId,name,updatedAt) VALUES('m','b2','Model',CURRENT_TIMESTAMP);");
    const original=(await db.execute("SELECT id,brandId,name FROM CatalogModel")).rows;
    await applyMigrations(db,["20270105000000_catalog_brand_directory"]);
    const identities=(await db.execute("SELECT id,name,normalizedName FROM CatalogBrandIdentity")).rows;
    assert.equal(identities.length,1);
    assert.equal(identities[0].normalizedName,"gildan");
    const references=(await db.execute("SELECT id,identityId FROM CatalogBrand ORDER BY id")).rows;
    assert.equal(references[0].identityId,identities[0].id);
    assert.equal(references[1].identityId,identities[0].id);
    assert.equal(references[2].identityId,null);
    assert.deepEqual((await db.execute("SELECT id,brandId,name FROM CatalogModel")).rows,original);
    assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length,0);
  } finally{scratch.cleanup();}
});