import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import {inBusinessScope,seedBusinessScope} from "../../test-support/business-test";
import {test} from "node:test";
import {createScratchDb,applyMigrations,listMigrations} from "../../test-support/scratch-db";
import {emptyFlexibleSpec,flexibleSpecSchema,flexibleCombinations,combinationKey,pruneCombinations,isApparelCategory,suggestedAttributes} from "./product-spec";

test("flexible specification permits no variants, validates axes and combinations, and suggests fields",()=>{
  assert.equal(flexibleSpecSchema.safeParse(emptyFlexibleSpec()).success,true);
  const axes=[{name:"Capacity",values:["11 oz","15 oz"]},{name:"Finish",values:["Matte","Glossy"]}];
  assert.deepEqual(flexibleCombinations(axes),[["11 oz","Matte"],["11 oz","Glossy"],["15 oz","Matte"],["15 oz","Glossy"]]);
  assert.notEqual(combinationKey(["a|b","c"]),combinationKey(["a","b|c"]));
  assert.equal(flexibleSpecSchema.safeParse({...emptyFlexibleSpec(),axes:[{name:"Size",values:["S","s"]}]}).success,false);
  assert.equal(flexibleSpecSchema.safeParse({...emptyFlexibleSpec(),axes,combinations:[{keys:["XXL","Matte"],cost:1,enabled:true}]}).success,false);
  assert.equal(flexibleSpecSchema.safeParse({...emptyFlexibleSpec(),axes:[{name:"A",values:Array.from({length:21},(_,i)=>String(i))},{name:"B",values:Array.from({length:21},(_,i)=>String(i))}]}).success,false);
  assert.deepEqual(pruneCombinations([{name:"Capacity",values:["11 oz"]}],[{keys:["15 oz"],cost:5,enabled:true}]),[]);
  assert.equal(isApparelCategory("Clothing"),true);assert.equal(isApparelCategory("Jewelry"),false);
  assert.ok(suggestedAttributes("Home & Living","Mugs","").includes("capacity"));
  assert.ok(suggestedAttributes("Jewelry","Necklaces","").includes("chainLength"));
});

test("flexible catalog migration preserves legacy records; model variants, independent suppliers and profile costs work", async()=>{
  const scratch=await createScratchDb({upTo:"20270105000000_catalog_brand_directory"});
  process.env.DATABASE_URL=scratch.url;
  // Seed legacy SQL before the additive migration; no real database is used.
  await scratch.client.execute("INSERT INTO CatalogCategory(id,name,sortOrder,createdAt) VALUES('legacy-cat','Legacy',0,CURRENT_TIMESTAMP)");
  await scratch.client.execute("INSERT INTO CatalogBrand(id,categoryId,name,sortOrder,createdAt) VALUES('legacy-brand','legacy-cat','Legacy Brand',0,CURRENT_TIMESTAMP)");
  await scratch.client.execute({sql:"INSERT INTO CatalogModel(id,brandId,name,sizes,costs,createdAt,updatedAt) VALUES('legacy-model','legacy-brand','Legacy T-shirt',?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",args:['["S","M"]','{"S":4}']});
  await applyMigrations(scratch.client,listMigrations().filter(name => name > "20270105000000_catalog_brand_directory"));
  await seedBusinessScope();
  await inBusinessScope(async () => {
    const {prisma}=await import("@/lib/db");
    const tree=await import("./tree");
    const svc=await import("./service");
    const {getProfile}=await import("@/lib/repositories/profiles");
    try{
      const legacy=await tree.getCatalogStyle("legacy-model"); assert.equal(legacy?.productSpec,null);assert.deepEqual(legacy?.sizes,["S","M"]);assert.deepEqual(legacy?.costs,{S:4});
      const cat=await tree.createCategory("Home & Living");
      const brand=await tree.createBrand(cat,"Brand A");
      const productSpec={...emptyFlexibleSpec(),attributes:[{name:"Material",value:"Ceramic"}],axes:[{name:"Capacity",values:["11 oz","15 oz"]},{name:"Finish",values:["Gloss","Matte"]}],baseCost:4,combinations:[{keys:["15 oz","Matte"],cost:7,enabled:true},{keys:["11 oz","Matte"],cost:null,enabled:false}]};
      const model=await tree.createModel(brand,{name:"Mug",kind:"Mug",ageGroup:"unspecified",productSpec,supplierNames:["Supplier A","supplier a","Supplier B"]});
      const other=await tree.createModel(brand,{name:"Ornament",productSpec:{...emptyFlexibleSpec(),baseCost:2},supplierNames:["SUPPLIER A"]});
      assert.equal(await prisma.catalogSupplier.count(),2);assert.equal(await prisma.catalogModelSupplier.count(),3);
      const stored=await tree.getCatalogStyle(model);assert.deepEqual(stored?.productSpec,productSpec);assert.deepEqual(stored?.supplierNames,["Supplier A","Supplier B"]);
      assert.equal(stored?.brand,"Brand A");
      const preview=await svc.previewProfileFromModels([{id:model,label:""}]);assert.equal(preview.enabled,3);assert.equal(preview.products,4);assert.deepEqual(preview.errors,[]);
      const created=await svc.createProfileFromModels([{id:model,label:""}]);
      const profile=await getProfile(created.id);assert.equal(profile?.baseCostCents,400);
      assert.deepEqual(profile?.variationModel.variations.map(v=>v.name),["Capacity","Finish"]);
      assert.equal(profile?.variationModel.combos.find(c=>combinationKey(c.keys)===combinationKey(["15 oz","Matte"]))?.costCents,700);
      assert.equal(profile?.variationModel.combos.find(c=>combinationKey(c.keys)===combinationKey(["11 oz","Matte"]))?.enabled,false);
      const flat=await svc.createProfileFromModels([{id:other,label:""}]);const p=await getProfile(flat.id);assert.equal(p?.variationModel.variations.length,0);assert.equal(p?.baseCostCents,200);
      assert.ok((await svc.previewProfileFromModels([{id:model,label:""},{id:other,label:""}])).errors.includes("flexibleSingle"));
      await tree.updateModel(model,{name:"Mug",productSpec:{...productSpec,baseCost:6},supplierNames:["Supplier B"]});
      await svc.applyProfileSync(created.id);
      assert.equal((await getProfile(created.id))?.baseCostCents,600);
      assert.equal(await prisma.catalogSupplier.count(),2);assert.deepEqual((await tree.getCatalogStyle(model))?.supplierNames,["Supplier B"]);
      await tree.updateModel(model,{name:"Mug renamed"});
      assert.equal((await tree.getCatalogStyle(model))?.productSpec?.baseCost,6);
      assert.deepEqual((await tree.getCatalogStyle(model))?.supplierNames,["Supplier B"]);
      assert.equal((await tree.getCatalogStyle("legacy-model"))?.productSpec,null);
    }finally{await prisma.$disconnect();scratch.cleanup()}
  });
});
