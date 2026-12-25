import "../test-support/server-only-stub";
import {test} from "node:test";
import assert from "node:assert/strict";
import {seedBusinessScope,inBusinessScope} from "../test-support/business-test";
import {createScratchDb} from "../test-support/scratch-db";
import {matches,encodeRule,parseRule,emptyRule,type Rule} from "./tag-rules";

test("tag rules reject malformed, duplicate and empty audiences",()=>{
  assert.equal(parseRule("policy:{}"),null);
  assert.equal(matches({...emptyRule,mode:"every"},new Set()),false);
  for(const tags of [[],["x","x"]])assert.throws(()=>encodeRule({...emptyRule,mode:"any",tags}));
  assert.throws(()=>encodeRule({...emptyRule,mode:"all",tags:["x"]}));
  assert.equal(matches({...emptyRule,labels:["pets"]},new Set(["pets"])),false);
});

test("owner tags separate labels from access, reevaluate membership and isolate individual files",async()=>{
  const scratch=await createScratchDb();
  const old={DATABASE_URL:process.env.DATABASE_URL,VERCEL_ENV:process.env.VERCEL_ENV};
  process.env.DATABASE_URL=scratch.url;
  delete process.env.VERCEL_ENV;
  try{
    const {platformPrisma:db}=await import("./db");
    await seedBusinessScope();
    const {getBusinessScope}=await import("./business-scope");
    const session=await inBusinessScope(async()=>(await getBusinessScope()).session!);
    const {tagState,updateTags}=await import("./tag-editor");
    const {shopGrants}=await import("./resource-scope");
    const {tagReferences}=await import("./shop-group-editor");
    const {manageResource}=await import("./resource-library");
    const workspaceId="owner",homeShopId="scratch-shop";
    for(const id of ["a","b","c"])await db.authWorkspaceShop.create({data:{workspaceId,id,etsyShopId:"test-"+id}});
    for(const [id,shops] of [["pets",["a","b"]],["art",["a"]]] as const){
      await db.shopGroup.create({data:{id,name:id,workspaceId,shopIds:JSON.stringify(shops)}});
    }
    await db.section.create({data:{workspaceId,homeShopId,id:"folder",name:"Folder",code:"ABC"}});
    await db.sku.create({data:{workspaceId,id:"sku",sectionId:"folder",number:1,code:"ABC1",displayName:"Example"}});
    await db.skuDesign.create({data:{workspaceId,id:"design",skuId:"sku",number:1,originalName:"a.png"}});
    for(const id of ["first","second"])await db.skuFile.create({data:{
      workspaceId,id,skuId:"sku",designId:"design",driveFileId:"drive-"+id,fileName:id+".png",originalName:id+".png",
      role:id==="first"?"front":"back",sizeBytes:1,mimeType:"image/png",status:"uploaded"}});
    const state=()=>tagState(db,session);
    const grants=(id:string)=>shopGrants(db,workspaceId,id);
    const initial=await state();
    const label={revision:initial.revision,operation:"add",tags:["art"],items:["Section:folder"],mode:"keep",confirm:false};
    await updateTags(session,label);
    assert.equal((await grants("a")).Section,undefined);
    assert.equal((await tagReferences(db,workspaceId,"art")).length,1);
    await assert.rejects(updateTags(session,label),/stale/);
    await assert.rejects(updateTags(session,{...label,revision:(await state()).revision,tags:["foreign"]}),/invalid/);
    const share=async(key:string,mode:Rule["mode"],tags?:string[],confirm=true)=>updateTags(session,{
      revision:(await state()).revision,operation:"share",mode,tags,items:[key],confirm,
    });
    const folder="Section:folder";
    await assert.rejects(share(folder,"all",undefined,false),/confirm/);
    await share(folder,"every",["pets","art"]);
    assert.deepEqual((await grants("a")).Section,["folder"]);
    assert.equal((await grants("b")).Section,undefined);
    await assert.rejects(share("SkuFile:first","all"),/hierarchy/);
    await db.shopGroup.update({where:{id:"art"},data:{shopIds:"[]"}});
    assert.equal((await grants("a")).Section,undefined);
    await share(folder,"any",["pets","art"]);
    assert.deepEqual((await grants("b")).Section,["folder"]);
    assert.equal((await grants("c")).Section,undefined);
    await share(folder,"all");
    assert.deepEqual((await grants("c")).Section,["folder"]);
    assert.equal((await shopGrants(db,workspaceId,"a",false)).Section,undefined);
    await share(folder,"private");
    assert.equal((await grants("a")).Section,undefined);
    await share("SkuFile:first","any",["pets"]);
    assert.deepEqual((await grants("a")).SkuFile,["first"]);
    assert.equal((await grants("a")).SkuDesign,undefined);
    await assert.rejects(share(folder,"all"),/hierarchy/);
    await assert.rejects(manageResource(session,"Section","folder","share","shop:a"));
    await share("SkuFile:first","private");
    await share("SkuDesign:design","all");
    assert.deepEqual((await grants("a")).SkuDesign,["design"]);
    assert.equal((await shopGrants(db,"another-owner","a")).SkuDesign,undefined);
  }finally{
    scratch.cleanup();
    for(const [key,value] of Object.entries(old))if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
});
