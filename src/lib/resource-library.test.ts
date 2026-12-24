import "../test-support/server-only-stub";
import {test} from "node:test";
import assert from "node:assert/strict";
import { createScratchDb,applyMigrations } from "../test-support/scratch-db";
import {seedBusinessScope,inBusinessScope} from "../test-support/business-test";
import {getBusinessScope,withJobScope} from "./business-scope";

test("resource migration preserves unowned folders, links and Drive references",async()=>{
  const scratch=await createScratchDb({upTo:"20270113000000_business_scope"});
  try{
    await scratch.client.execute("INSERT INTO Section(id,workspaceId,name,code,driveFolderId,updatedAt) VALUES ('one','owner','Gifts','GFT','unchanged',CURRENT_TIMESTAMP)");
    const tx=await scratch.client.transaction("write");
    try{
      await tx.execute('ALTER TABLE Section ADD COLUMN homeShopId TEXT NOT NULL DEFAULT \'\'');
    }finally{await tx.rollback();}
    await applyMigrations(scratch.client,["20270114000000_shop_teams"]);
    const result=(await scratch.client.execute("SELECT * FROM Section WHERE id='one'")).rows[0];
    assert.equal(result.homeShopId,"");
    assert.equal(result.driveFolderId,"unchanged");
    assert.equal((await scratch.client.execute("PRAGMA foreign_key_check")).rows.length,0);
  }finally{scratch.cleanup();}
});

test("private folders, profiles and SKUs, group sharing, duplicate routes, review and draft protection",async()=>{
  const scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;
  const {prisma,platformPrisma:db}=await import("./db");
  const {manageResource}=await import("./resource-library");
  const {copyToCurrentShop}=await import("./resource-copy");
  try{
    await seedBusinessScope();
    const workspaceId="owner",shopRecordId="second";
    await db.authWorkspaceShop.create({data:{id:shopRecordId,etsyShopId:"42",workspaceId}});
    const session=await inBusinessScope(async()=>(await getBusinessScope()).session!);
    const folder=await inBusinessScope(async()=>await prisma.section.create({data:{name:"Gifts",code:"GF"}}));
    const profile=await inBusinessScope(async()=>await prisma.listingProfile.create({data:{name:"Basic",description:"",price:100}}));
    await inBusinessScope(async()=>await prisma.sku.create({data:{sectionId:folder.id,code:"GF-0001",number:1,displayName:"GF-0001"}}));
    const target=<T>(fn:()=>Promise<T>)=>withJobScope(workspaceId,shopRecordId,fn);
    await target(async()=>{
      assert.equal(await prisma.section.findUnique({where:{id:folder.id}}),null);
      assert.equal(await prisma.sku.count(),0);
      assert.equal(await prisma.listingProfile.count(),0);
      await prisma.section.create({data:{name:"Gifts",code:"GT"}});
    });
    const group=await db.shopGroup.create({data:{workspaceId,name:"Summer",shopIds:JSON.stringify([shopRecordId,shopRecordId])}});
    const grant="group:"+group.id;
    for(const to of [grant,"shop:second"])assert.equal(await manageResource(session,"Section",folder.id,"share",to),"saved");
    await manageResource(session,"ListingProfile",profile.id,"share",grant);
    await target(async()=>{
      assert.equal(await prisma.sku.count(),1);
      assert.equal(await prisma.section.count(),2);
      assert.equal(await prisma.listingProfile.count(),1);
      assert.equal((await prisma.section.updateMany({where:{id:folder.id},data:{name:"Wrong"}})).count,0);
      await prisma.listing.create({data:{title:"New",description:"",price:100,sectionId:folder.id}});
      assert.equal(await copyToCurrentShop("Section",folder.id),"copied");
      assert.equal(await prisma.sku.count(),2);
    });
    assert.equal(await manageResource(session,"Section",folder.id,"remove",grant),"saved");
    assert.equal(await manageResource(session,"Section",folder.id,"remove","shop:second"),"drafts");
    await db.listing.deleteMany({where:{workspaceId,shopRecordId}});
    assert.equal(await manageResource(session,"Section",folder.id,"remove","shop:second"),"saved");
    await target(async()=>assert.equal(await prisma.sku.count(),1));
    const old=await db.section.create({data:{name:"Review",code:"RV"}});
    await target(async()=>assert.equal(await prisma.section.findUnique({where:{id:old.id}}),null));
    assert.equal(await manageResource(session,"Section",old.id,"assign","shop:second"),"saved");
    await target(async()=>assert.ok(await prisma.section.findUnique({where:{id:old.id}})));
    await assert.rejects(manageResource(session,"Section",folder.id,"share","shop:foreign"));
  }finally{await db.$disconnect();scratch.cleanup();}
});
