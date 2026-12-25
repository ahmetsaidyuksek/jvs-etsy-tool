import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import {createScratchDb} from "../../test-support/scratch-db";
import type {AuthSession} from "../auth/store";
import type {Permission} from "./permissions";

test("assigned files use scoped records, isolate linked resources and recheck permissions on restore",async()=>{
  const scratch=await createScratchDb();
  const previous={DATABASE_URL:process.env.DATABASE_URL,VERCEL_ENV:process.env.VERCEL_ENV};
  process.env.DATABASE_URL=scratch.url;
  process.env.VERCEL_ENV="development";
  try{
    const {platformPrisma:db}=await import("../db");
    const {filePanel,assignedDownload,mutateAssignedFile}=await import("./files");
    const {changeAssigned}=await import("./access");
    const accountId="member";
    const workspaceId="host",shopRecordId="store-a";
    const own={workspaceId,shopRecordId};
    const session={accountId,workspaceId:"guest-workspace",emailVerified:true,mfaVerifiedAt:new Date(),version:1,tokenHash:"scratch-session"} as AuthSession;
    await db.authAccount.create({data:{id:accountId,email:"member@example.test",passwordHash:"unused",emailVerifiedAt:new Date()}});
    for(const id of [workspaceId,session.workspaceId]){
      await db.authWorkspace.create({data:{id,name:id}});
      await db.authMembership.create({data:{accountId,workspaceId:id,role:id===workspaceId?"member":"owner"}});
    }
    await db.authSession.create({data:{
      tokenHash:session.tokenHash,workspaceId:session.workspaceId,accountId,accountVersion:1,method:"password",
      expiresAt:new Date(Date.now()+3600000),mfaVerifiedAt:session.mfaVerifiedAt,
    }});
    const keys:Permission[]=["designs.view","designs.upload","designs.download","designs.delete","mockups.view","mockups.edit","mockups.download","trash.restore","listings.view","listings.delete"];
    const overrides=(ks:Permission[])=>JSON.stringify(Object.fromEntries(ks.map(k=>[k,true])));
    await db.teamAssignment.create({data:{...own,accountId,overrides:overrides(keys)}});
    const color=await db.mockupColor.create({data:{workspaceId,name:"Color"}});
    for(const homeShopId of [shopRecordId,"store-b"]){
      await db.authWorkspaceShop.create({data:{workspaceId,id:homeShopId,etsyShopId:homeShopId}});
      const fields={workspaceId,homeShopId,id:homeShopId};
      await db.section.create({data:{...fields,name:homeShopId,code:homeShopId==="store-a"?"AAA":"BBB"}});
      await db.sku.create({data:{id:homeShopId,workspaceId,sectionId:homeShopId,number:1,code:homeShopId,displayName:homeShopId,driveFolderId:"drive-"+homeShopId}});
      await db.libraryMockup.create({data:{...fields,rank:1,colorId:color.id,status:"uploaded",fileName:homeShopId+".png",mimeType:"image/png",sizeBytes:16,driveFileId:"drive-mockup-"+homeShopId}});
    }
    const downloaded:string[]=[];
    const drive={
      async downloadFile(id:string){downloaded.push(id);return {body:Buffer.from("test"),contentType:"image/png"};},
      async ensureSkuFolder(id:string){
        const driveFolderId="drive-"+id;
        await db.sku.update({where:{id},data:{driveFolderId}});
        return {driveFolderId};
      },
      async uploadSmallFile(){return {id:"drive-upload-id",name:"upload.png"};},
      async trashFile(){assert.fail("No existing Drive file should be trashed");},
    };
    function act(action:string,record:string,newSku=false) {
      const form=new FormData();
      if(newSku)form.set("new","1");
      form.set("action",action);
      form.set("record",record);
      form.set("label","Side view");
      form.set("note","Test only");
      form.set("file",new File([Buffer.from("89504e470d0a1a0a0000000d49484452","hex")],"test.png",{type:"image/png"}));
      return mutateAssignedFile(session,shopRecordId,form,drive);
    }
    await assert.rejects(act("designs.upload","store-b"));
    await assert.rejects(act("mockups.edit","store-b"));
    await assert.rejects(assignedDownload(session,shopRecordId,"mockups.download","store-b",drive));
    await assert.rejects(assignedDownload(session,shopRecordId,"designs.download","drive-upload-id",drive));
    assert.equal(downloaded.length,0);
    await act("mockups.edit",shopRecordId);
    assert.equal((await db.libraryMockup.findUniqueOrThrow({where:{id:shopRecordId}})).viewLabel,"Side view");
    await act("designs.upload",shopRecordId);
    const design=await db.skuDesign.findFirstOrThrow({where:{workspaceId,skuId:shopRecordId}});
    const row=await db.skuFile.findFirstOrThrow({where:{workspaceId,designId:design.id}});
    await assignedDownload(session,shopRecordId,"designs.download",row.id,drive);
    await assignedDownload(session,shopRecordId,"mockups.download",shopRecordId,drive);
    assert.deepEqual(downloaded,["drive-upload-id","drive-mockup-store-a"]);
    await act("designs.delete",design.id);
    assert.equal(await db.skuFile.count(),0);
    const panel=await filePanel(session,shopRecordId,keys);
    assert.equal(panel.designs.length,1);
    assert.equal(panel.mockups.length,1);
    assert.equal(panel.trash.length,1);
    await act("trash.restore",panel.trash[0].id);
    await assert.rejects(act("trash.restore",panel.trash[0].id));
    assert.equal(await db.skuFile.count(),1);
    const grant=await db.resourceGrant.create({data:{workspaceId,kind:"Section",resourceId:shopRecordId,target:"shop:store-b"}});
    await assert.rejects(act("designs.delete",design.id));
    await db.resourceGrant.delete({where:{id:grant.id}});
    const disallowed=await db.mockupColor.create({data:{workspaceId,name:"Other color"}});
    const colorGrant=await db.resourceGrant.create({data:{workspaceId,kind:"MockupColor",resourceId:disallowed.id,target:"shop:"+shopRecordId}});
    await assert.rejects(act("mockups.edit",shopRecordId));
    await assert.rejects(assignedDownload(session,shopRecordId,"mockups.download",shopRecordId,drive));
    assert.equal((await filePanel(session,shopRecordId,keys)).mockups.length,0);
    await db.resourceGrant.delete({where:{id:colorGrant.id}});
    const shared=await db.resourceGrant.create({data:{workspaceId,kind:"LibraryMockup",resourceId:shopRecordId,target:"shop:store-b"}});
    await assert.rejects(act("mockups.edit",shopRecordId));
    await db.resourceGrant.delete({where:{id:shared.id}});
    const folder=await db.section.create({data:{workspaceId,homeShopId:shopRecordId,name:"Empty folder",code:"EMP"}});
    drive.uploadSmallFile=async()=>({id:"drive-fresh",name:"fresh.png"});
    await act("designs.upload",folder.id,true);
    const fresh=await db.sku.findFirstOrThrow({where:{workspaceId,sectionId:folder.id},include:{designs:true}});
    assert.equal(fresh.designs.length,1);
    assert.equal(fresh.status,"ready");
    const draft=await db.listing.create({data:{...own,title:"Local draft",description:"test",price:200}});
    const remove=new FormData();
    remove.set("action","listings.delete");
    remove.set("record",draft.id);
    assert.equal(await changeAssigned(session,shopRecordId,remove),true);
    const entry=await db.trashEntry.findFirstOrThrow({where:{...own,kind:"listing"}});
    await db.teamAssignment.updateMany({where:{...own,accountId},data:{overrides:overrides(["trash.restore"])}});
    await assert.rejects(act("trash.restore",entry.id));
    await assert.rejects(assignedDownload(session,shopRecordId,"mockups.download",shopRecordId,drive));
    await db.teamAssignment.updateMany({where:{...own,accountId},data:{overrides:overrides(keys)}});
    await act("trash.restore",entry.id);
    assert.equal(await db.listing.count({where:{...own,id:draft.id}}),1);
  }finally{
    scratch.cleanup();
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});
