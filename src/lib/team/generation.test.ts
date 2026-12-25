import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {createScratchDb} from "../../test-support/scratch-db";
import {permissions,missingPermissions} from "./permissions";
import {scopeSchema,summarize} from "./scope";
import type {AuthSession} from "../auth/store";

const additions=[
  "sales.buyer","listings.push","sections.sync","designs.upload","designs.download","designs.delete",
  "profiles.generate","mockups.edit","mockups.download","resources.copy","resources.edit","resources.share",
  "settings.edit","sync.preview","sync.apply","trash.restore",
] as const;

test("all 16 delegated operations can be assigned and denied separately without granting owner powers",()=>{
  const overrides=Object.fromEntries(permissions.map(k=>[k,true]));
  const [row]=scopeSchema.parse([{shopRecordId:"shop",expiresAt:null,roleVersion:null,roleId:null,overrides}]);
  const plan=summarize(row,[]);
  assert.equal(plan.valid,true);
  assert.equal(new Set(permissions).size,permissions.length);
  for(const key of additions){
    assert.ok(plan.keys.includes(key));
    assert.ok(!summarize({...row,overrides:{...row.overrides,[key]:false}},[]).keys.includes(key));
  }
  assert.ok(missingPermissions(["profiles.generate"]).includes("listings.create"));
  assert.ok(missingPermissions(["settings.partners"]).includes("settings.edit"));
  for(const key of ["owner","team.edit","drive.connect","listings.publish","trash.purge"]){
    assert.equal(scopeSchema.safeParse([{...row,overrides:{[key]:true}}]).success,false);
  }
});

test("assigned generation binds the ready SKU and profile to one shop, with actual cover rendering and revocation checks",async()=>{
  const scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;
  const {platformPrisma:db}=await import("../db");
  const {generateAssigned,generationOptions}=await import("./generation");
  const {withAssigned}=await import("./delegate");
  const {getBusinessScope}=await import("../business-scope");
  const workspaceId="host",accountId="operator",shopRecordId="store",personal="personal";
  const session={accountId,workspaceId:personal,tokenHash:"generation-fixture",version:1,emailVerified:true,mfaVerifiedAt:new Date()} as AuthSession;
  const assignment={accountId,workspaceId,shopRecordId};
  const where={accountId_workspaceId_shopRecordId:assignment};
  const rights={"listings.view":true,"listings.create":true,"profiles.generate":true,"profiles.use":true,"designs.view":true,"mockups.view":true};
  try{
    await db.authWorkspace.createMany({data:[workspaceId,personal].map(id=>({id,name:id}))});
    await db.authAccount.create({data:{id:accountId,email:"operator@example.test",passwordHash:"test",emailVerifiedAt:new Date()}});
    await db.authMembership.createMany({data:[{accountId,workspaceId,role:"member"},{accountId,workspaceId:personal,role:"owner"}]});
    await db.authSession.create({data:{tokenHash:session.tokenHash,accountId,workspaceId:personal,accountVersion:1,method:"password",mfaVerifiedAt:new Date(),expiresAt:new Date(Date.now()+600000)}});
    for(const id of [shopRecordId,"other"])await db.authWorkspaceShop.create({data:{workspaceId,id,name:id,etsyShopId:id}});
    await db.teamAssignment.create({data:{...assignment,overrides:JSON.stringify(rights)}});
    const home={workspaceId,homeShopId:shopRecordId};
    const section=await db.section.create({data:{...home,name:"Gifts",code:"GF"}});
    const sku=await db.sku.create({data:{workspaceId,sectionId:section.id,number:1,code:"GF-0001",displayName:"GF-0001",status:"ready"}});
    const design=await db.skuDesign.create({data:{workspaceId,skuId:sku.id,number:1}});
    await db.skuFile.create({data:{workspaceId,skuId:sku.id,designId:design.id,role:"front",driveFileId:"file-art-00001",fileName:"art.png",mimeType:"image/png",sizeBytes:360,status:"uploaded"}});
    const profile=await db.listingProfile.create({data:{...home,name:"Gift box",description:"Local gift",price:1200}});
    const other=await db.listingProfile.create({data:{workspaceId,homeShopId:"other",name:"Hidden",description:"Hidden",price:55}});
    const color=await db.mockupColor.create({data:{workspaceId,name:"White"}});
    const mockup=await db.libraryMockup.create({data:{...home,rank:1,fileName:"cover.png",mimeType:"image/png",sizeBytes:360,
      colorId:color.id,driveFileId:"file-cover-00001",status:"uploaded",printAreas:JSON.stringify([
        {id:"a1",role:"front",x:0.2,y:0.2,w:0.6,h:0.6,alignH:"center",alignV:"middle",rotation:0,shading:0.2}
      ])}});
    await db.profileMockupLink.create({data:{workspaceId,profileId:profile.id,libraryMockupId:mockup.id,rank:1,isPrimary:true}});
    const selected=await generationOptions(session,shopRecordId);
    assert.deepEqual(selected.profiles,[{id:profile.id,name:"Gift box"}]);
    assert.equal(await db.teamEvent.count(),0);
    const request={skuId:sku.id,profileId:profile.id,cover:true};
    const png=(background:string)=>sharp({create:{width:100,height:100,channels:4,background}}).png().toBuffer();
    const uploaded:Buffer[]=[],removed:string[]=[];
    const drive={
      ensureDesignsFolder:async()=>"Designs",
      ensureFolderPath:async(parent:string,name:string)=>({id:parent+"/"+name,name}),
      downloadFile:async(id:string)=>({body:await png(id==="file-art-00001"?"red":"white"),contentType:"image/png"}),
      uploadServerFile:async({data,parentId}:{data:Uint8Array;parentId:string})=>{
        assert.equal(parentId,"Designs/Gifts/GF-0001");
        uploaded.push(Buffer.from(data));
        return {id:"output-"+uploaded.length};
      },
      trashFile:async(id:string)=>{removed.push(id);}
    };
    await assert.rejects(generateAssigned(session,"other",request,drive));
    await assert.rejects(generateAssigned(session,shopRecordId,{...request,profileId:other.id},drive));
    await assert.rejects(generateAssigned(session,shopRecordId,{...request,price:1},drive));
    assert.equal(uploaded.length,0);
    assert.equal(await generateAssigned(session,shopRecordId,request,drive),"created");
    assert.equal(await generateAssigned(session,shopRecordId,request,drive),"duplicate");
    assert.equal(uploaded.length,1);
    const pixels=await sharp(uploaded[0]).removeAlpha().raw().toBuffer();
    assert.ok(pixels[1]>200 && pixels[(50*100+50)*3+1]<80);
    const draft=await db.listing.findFirstOrThrow({where:{workspaceId,shopRecordId},include:{images:true}});
    assert.equal(draft.price,1200);
    assert.equal(draft.state,"draft");
    assert.equal(draft.etsyListingId,null);
    assert.equal(draft.images[0].driveFileId,"output-1");
    assert.equal(await db.generatedMockup.count({where:{workspaceId,shopRecordId}}),1);
    assert.deepEqual(removed,[]);
    await assert.rejects(withAssigned(session,shopRecordId,"profiles.generate",async()=>{
      const scope=await getBusinessScope();
      assert.equal(scope.session,null);
      assert.equal(scope.accountId,accountId);
      await db.teamAssignment.update({where,data:{overrides:JSON.stringify({...rights,"profiles.generate":false})}});
      await scope.delegated!.recheck();
    }),/access changed/);
    await assert.rejects(generationOptions(session,shopRecordId));
    await db.teamAssignment.update({where,data:{overrides:JSON.stringify(rights)}});
    await db.authSession.update({where:{tokenHash:session.tokenHash},data:{mfaVerifiedAt:null}});
    await assert.rejects(generationOptions(session,shopRecordId));
    assert.equal(await db.listing.count(),1);
  }finally{await db.$disconnect();scratch.cleanup();}
});
