import "../test-support/server-only-stub";
import {test} from "node:test";
import assert from "node:assert/strict";
import {createScratchDb} from "../test-support/scratch-db";

test("review loads saved Drive references from pending resources in just one workspace",async()=>{
  const scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;
  const {platformPrisma:db}=await import("./db");
  const {reviewReferences,checkReferences}=await import("./library-review");
  try{
    await db.authWorkspace.create({data:{id:"other",name:"Other"}});
    await db.authWorkspaceShop.create({data:{id:"assigned",workspaceId:"owner",etsyShopId:"452"}});
    for(const [id,workspaceId,homeShopId] of [["one","owner",""],["two","other",""],["three","owner","assigned"]]){
      await db.section.create({data:{id,workspaceId,homeShopId,name:id,code:id,driveFolderId:id}});
    }
    const refs=await reviewReferences(db,"owner",["one","two","three","unknown"].map(id=>({kind:"Section",id})));
    assert.deepEqual(refs,[{id:"one",folder:true}]);
    const read=async(id:string)=>({id,name:"fixture",mimeType:"application/vnd.google-apps.folder"});
    assert.deepEqual(await checkReferences(refs,0,read),{ok:1,total:1,checked:1});
    assert.equal((await checkReferences(refs,0,async id=>({...await read(id),trashed:true}))).ok,0);
    assert.equal((await checkReferences(refs,0,async()=>{throw Error("unavailable");})).ok,0);
    const batch=Array.from({length:22},(_,i)=>({id:String(i),folder:i!==3}));
    assert.deepEqual(await checkReferences(batch,0,read),{ok:19,total:22,checked:20});
    assert.deepEqual(await checkReferences(batch,20,read),{ok:2,total:22,checked:2});
    assert.equal(await db.section.count(),3);
  }finally{await db.$disconnect();scratch.cleanup();}
});
