import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import {createScratchDb} from "../../test-support/scratch-db";
import type {AuthSession} from "../auth/store";
import type {Permission} from "../team/permissions";

test("assigned Drive requests use the shop workspace, recheck access and hide connection controls", async () => {
  const scratch=await createScratchDb();
  const previous={DATABASE_URL:process.env.DATABASE_URL,VERCEL_ENV:process.env.VERCEL_ENV};
  process.env.DATABASE_URL=scratch.url;
  delete process.env.VERCEL_ENV;
  const savedFetch = globalThis.fetch;
  const secret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "scratch-drive-owner-scope-test-credential";
  try{
    const {platformPrisma:db}=await import("../db");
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
    const keys:Permission[]=["designs.view", "designs.download", "designs.upload", "settings.view"];
    const overrides=(ks:Permission[])=>JSON.stringify(Object.fromEntries(ks.map(k=>[k,true])));
    await db.teamAssignment.create({data:{...own,accountId,overrides:overrides(keys)}});
    await db.authWorkspaceShop.create({data:{workspaceId,id:shopRecordId,etsyShopId:"example-shop"}});
    const {withAssigned}=await import("../team/delegate");
    const {runWithTestScope}=await import("../business-scope");
    const {encrypt}=await import("../crypto");
    const {checkAssignedDrive}=await import("./status");
    const {storagePath,ensureCategoryFolder,ensureFeatureFolder,prepareDriveFolder}=await import("./feature-folders");
    const {getConnectionInfo,disconnectGoogle,getAccessTokenInfo,setRootFolder}=await import("./connection");
    const {browseDrive}=await import("./browse");
    const {listChildren,downloadFile,ensureRootFolder}=await import("./client");
    const {assignedDownload, mutateAssignedFile}=await import("../team/files");
    const ownerScope = {
      workspaceId, accountId:"owner-test", shopRecordId, session:null, system:true, allShops:false,
      activeIds:[shopRecordId], shop:null,
    };
    const seed = (workspaceId:string) => db.googleConnection.create({data:{
      id:"workspace:"+workspaceId,workspaceId,accessToken:encrypt("fixture-"+workspaceId),refreshToken:encrypt("unused"),
      expiresAt:new Date(Date.now()+3600000),scopes:"test",rootFolderId:"folder-"+workspaceId,
    }});
    await seed(session.workspaceId);
    const requests:string[]=[];
    let revoke=false;
    const created:{name:string;parents:string[]}[]=[];
    globalThis.fetch=async (url,init)=>{
      requests.push(String(url));
      assert.equal(new Headers(init?.headers).get("authorization"),"Bearer fixture-host");
      if(revoke)await db.teamAssignment.deleteMany({where:{...own,accountId}});
      if(String(url).includes("/upload/drive/")) {
        assert.ok(Buffer.from(init?.body as Uint8Array).toString().includes("fixture-folder-5"));
        return Response.json({id:"simulated-upload",name:"test.png"});
      }
      if(init?.method==="POST") {
        const folder = JSON.parse(String(init.body));
        created.push(folder);
        return Response.json({id:"fixture-folder-"+created.length,name:folder.name});
      }
      if (String(url).includes("q="))return Response.json({files:[]});
      if(String(url).includes("alt=media"))return new Response("pixels");
      return Response.json({id:"folder-host",mimeType:"application/vnd.google-apps.folder",trashed:false});
    };
    const key="designs.download";
    const run=<T>(work:()=>Promise<T>)=>withAssigned(session,shopRecordId,key,work);
    assert.deepEqual(await run(()=>storagePath()), ["Shops",shopRecordId]);
    assert.deepEqual(await runWithTestScope({...ownerScope,shopRecordId:null},()=>storagePath()), ["Shared Library"]);
    assert.deepEqual(await runWithTestScope(ownerScope,()=>storagePath(true)), ["Shared Library"]);
    await assert.rejects(run(()=>downloadFile("design-123456")));
    await seed(workspaceId);
    await run(async()=>{
      await assert.rejects(prepareDriveFolder(false,shopRecordId));
      await assert.rejects(storagePath(true));
      await assert.rejects(getConnectionInfo());
      await assert.rejects(getAccessTokenInfo());
      await assert.rejects(disconnectGoogle());
      await assert.rejects(setRootFolder("test-folder","Test"));
      await assert.rejects(browseDrive({mode:"files"}));
      await assert.rejects(listChildren("folder-host"));
    });
    await assert.rejects(checkAssignedDrive(session,shopRecordId));
    assert.equal(requests.length,0);
    await db.teamAssignment.updateMany({where:{...own,accountId},data:{fixedRole:"fixed:admin",overrides:"{}"}});
    assert.equal(await checkAssignedDrive(session,shopRecordId),true);
    assert.ok(requests[0].includes("/files/folder-host"));
    await withAssigned(session,shopRecordId,"designs.upload",async()=>{
      assert.equal((await ensureRootFolder()).id,"folder-host");
      assert.equal(await ensureCategoryFolder(),"fixture-folder-2");
      assert.deepEqual(created.map(({name,parents})=>[name,...parents]),[
        ["Shops","folder-host"],[shopRecordId,"fixture-folder-1"],
      ]);
    });
    const owner={...ownerScope,session:{workspaceId,role:"owner",accountId:ownerScope.accountId} as AuthSession};
    await runWithTestScope(owner,async()=>{
      created.length=0;
      await assert.rejects(prepareDriveFolder(false,"store-b"));
      await prepareDriveFolder(false,shopRecordId);
      await prepareDriveFolder(true,null);
      assert.deepEqual(created.map(f=>f.name),["Shops",shopRecordId,"Shared Library"]);
      created.length=0;
      await db.setting.create({data:{workspaceId,key:"drive_folder_profiles",value:JSON.stringify({id:"legacy-folder",name:"Old"})}});
      await ensureFeatureFolder("profiles");
      await ensureFeatureFolder("catalog");
      assert.deepEqual(created.map(f=>f.name),["Shops",shopRecordId,"Profiles","Shared Library","Catalog Images"]);
      assert.ok(!requests.some(r=>r.includes("legacy-folder")));
    });
    await db.authWorkspaceShop.create({data:{workspaceId,id:"store-b",etsyShopId:"test-shop-b"}});
    for(const homeShopId of [shopRecordId,"store-b"]){
      await db.section.create({data:{workspaceId,homeShopId,id:homeShopId,name:homeShopId,code:homeShopId==="store-a"?"AAA":"BBB"}});
      await db.sku.create({data:{workspaceId,id:homeShopId,sectionId:homeShopId,number:1,code:homeShopId,displayName:homeShopId}});
      await db.skuDesign.create({data:{workspaceId,id:homeShopId,skuId:homeShopId,number:1,originalName:"design.png"}});
      await db.skuFile.create({data:{workspaceId,id:homeShopId,skuId:homeShopId,designId:homeShopId,driveFileId:"design-"+homeShopId,
        fileName:"design.png",originalName:"design.png",role:"front",sizeBytes:6,mimeType:"image/png",status:"uploaded"}});
    }
    const upload = new FormData();
    upload.set("action","designs.upload");
    upload.set("record",shopRecordId);
    upload.set("file",new File([Buffer.from("89504e470d0a1a0a0000000d49484452","hex")],"test.png",{type:"image/png"}));
    created.length=0;
    await mutateAssignedFile(session,shopRecordId,upload);
    assert.deepEqual(created.map(item=>item.name),["Shops",shopRecordId,"Designs",shopRecordId,shopRecordId]);
    assert.equal(await db.skuFile.count({where:{workspaceId,skuId:shopRecordId,driveFileId:"simulated-upload"}}),1);
    const before=requests.length;
    await assert.rejects(assignedDownload(session,shopRecordId,key,"store-b"));
    assert.equal(requests.length,before);
    const result=await assignedDownload(session,shopRecordId,key,shopRecordId);
    assert.equal(result.body.toString(),"pixels");
    assert.ok(requests.at(-1)?.includes("design-store-a"));
    const {taggedDownload,taggedFiles}=await import("../tag-files");
    const {encodeRule}=await import("../tag-rules");
    const rule={workspaceId,kind:"SkuFile",resourceId:"store-b",target:encodeRule({mode:"all",tags:[],labels:[]})};
    await db.resourceGrant.create({data:rule});
    assert.deepEqual(await taggedFiles(session,shopRecordId,true),[{id:"store-b",fileName:"design.png"}]);
    assert.equal((await taggedDownload(session,shopRecordId,"store-b",true)).body.toString(),"pixels");
    await db.teamAssignment.updateMany({where:{...own,accountId},data:{fixedRole:null,overrides:overrides(keys)}});
    await assert.rejects(taggedDownload(session,shopRecordId,"store-b",true));
    await db.teamAssignment.updateMany({where:{...own,accountId},data:{fixedRole:"fixed:admin",overrides:"{}"}});
    await assert.rejects(taggedDownload(session,shopRecordId,"store-b",true,async(...args)=>{
      const file=await downloadFile(...args);
      await db.resourceGrant.deleteMany({where:rule});
      return file;
    }),/access changed/i);
    revoke=true;
    await assert.rejects(assignedDownload(session,shopRecordId,key,shopRecordId));
    const after=requests.length;
    await assert.rejects(assignedDownload(session,shopRecordId,key,shopRecordId));
    assert.equal(requests.length,after);
    assert.equal(await db.googleConnection.count(),2);
  }finally{
    globalThis.fetch=savedFetch;
    if(secret===undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET=secret;
    scratch.cleanup();
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});
