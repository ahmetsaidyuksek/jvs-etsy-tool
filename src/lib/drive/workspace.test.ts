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
    await db.authWorkspaceShop.create({data:{workspaceId,id:shopRecordId,name:"Example Prints",etsyShopId:"example-shop"}});
    const {withAssigned}=await import("../team/delegate");
    const {runWithTestScope}=await import("../business-scope");
    const {encrypt}=await import("../crypto");
    const {checkAssignedDrive}=await import("./status");
    const {ensureDesignsFolder,ensureFeatureFolder,peekFeatureFolder}=await import("./feature-folders");
    const {getConnectionInfo,disconnectGoogle,getAccessTokenInfo,setRootFolder}=await import("./connection");
    const {browseDrive}=await import("./browse");
    const {listChildren,downloadFile,ensureRootFolder}=await import("./client");
    const {assignedDownload, mutateAssignedFile}=await import("../team/files");
    const ownerScope = {
      workspaceId, accountId:"owner-test", shopRecordId, session:null, system:true, allShops:false,
      activeIds:[shopRecordId], shop:{id:shopRecordId,name:"Example Prints",source:"managed",etsyShopId:"example-shop"},
    };
    const seed = (workspaceId:string) => db.googleConnection.create({data:{
      id:"workspace:"+workspaceId,workspaceId,accessToken:encrypt("fixture-"+workspaceId),refreshToken:encrypt("unused"),
      expiresAt:new Date(Date.now()+3600000),scopes:"test",rootFolderId:"folder-"+workspaceId,rootFolderName:"Workspace",
    }});
    await seed(session.workspaceId);
    const requests:string[]=[];
    const folderById=new Map<string,{id:string;name:string;parents:string[]}>();
    const folder=(id:string,name:string,parents:string[]=[])=>({
      id,name,parents,trashed:false,mimeType:"application/vnd.google-apps.folder",
    });
    let revoke=false;
    const created:{name:string;parents:string[]}[]=[];
    globalThis.fetch=async (url,init)=>{
      requests.push(String(url));
      assert.equal(new Headers(init?.headers).get("authorization"),"Bearer fixture-host");
      if(revoke)await db.teamAssignment.deleteMany({where:{...own,accountId}});
      if(String(url).includes("/upload/drive/")) {
        assert.ok(Buffer.from(init?.body as Uint8Array).toString().includes("fixture-folder-13"));
        return Response.json({id:"simulated-upload",name:"test.png"});
      }
      if(init?.method==="POST") {
        const folder = JSON.parse(String(init.body));
        created.push(folder);
        const row={...folder,id:"fixture-folder-"+created.length};
        folderById.set(row.id,row);
        return Response.json(row);
      }
      const parsed=new URL(String(url));
      const query=parsed.searchParams.get("q");
      if(query){
        const matches=[...folderById.values()].filter(row=>
          query.includes("'"+row.parents[0]+"' in parents") && (!query.includes("name=")||query.includes("name='"+row.name+"'")));
        return Response.json({files:matches});
      }
      if(parsed.searchParams.get("alt")==="media")return new Response("pixels");
      const id=parsed.pathname.split("/").at(-1)!;
      if(id==="folder-host")return Response.json(folder(id,"Workspace"));
      const row=folderById.get(id);
      return row?Response.json({trashed:false,...row,ownedByMe:true,shared:false,capabilities:{canAddChildren:true}}):new Response(null,{status:404});
    };
    const key="designs.download";
    const run=<T>(work:()=>Promise<T>)=>withAssigned(session,shopRecordId,key,work);
    await assert.rejects(run(()=>downloadFile("design-123456")));
    await seed(workspaceId);
    await run(async()=>{
      await assert.rejects(ensureFeatureFolder("catalog"));
      await assert.rejects(ensureFeatureFolder("backups"));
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
      assert.equal(await ensureDesignsFolder(),"fixture-folder-3");
      assert.deepEqual(created.map(({name,parents})=>[name,...parents]),[
        ["Shops","folder-host"],["Example Prints","fixture-folder-1"],["Designs","fixture-folder-2"],
      ]);
    });
    const owner={...ownerScope,session:{workspaceId,role:"owner",accountId:ownerScope.accountId} as AuthSession};
    await runWithTestScope(owner,async()=>{
      for(const feature of ["profiles","backups"]){
        await db.setting.create({data:{workspaceId,key:"drive_folder_"+feature,value:JSON.stringify({id:"legacy-folder",name:"Old"})}});
      }
      await db.catalogCategory.create({data:{workspaceId,name:"Ignored Category"}});
      assert.equal(await peekFeatureFolder("profiles"),null);
      assert.equal(created.length,3);
      await ensureFeatureFolder("profiles");
      await ensureFeatureFolder("mockupLibrary");
      await ensureFeatureFolder("catalog");
      await ensureFeatureFolder("backups");
      assert.equal(await peekFeatureFolder("profiles"),"fixture-folder-4");
      assert.equal(await peekFeatureFolder("backups"),"fixture-folder-8");
      assert.deepEqual(created.map(({name,parents})=>[name,...parents]).slice(3),[
        ["Profiles","fixture-folder-2"],["Mockups","fixture-folder-2"],
        ["Shared Library","folder-host"],["Catalog Images","fixture-folder-6"],["Backups","folder-host"],
      ]);
      assert.ok(!requests.some(r=>r.includes("legacy-folder")));
    });
    await runWithTestScope({...owner,shop:null,shopRecordId:null},async()=>{
      await ensureDesignsFolder();
      await ensureFeatureFolder("profiles");
      await ensureFeatureFolder("mockupLibrary");
      assert.deepEqual(created.slice(8).map(f=>[f.name,...f.parents]),[
        ["Designs","fixture-folder-6"],["Profiles","fixture-folder-6"],["Mockups","fixture-folder-6"],
      ]);
    });
    await db.authWorkspaceShop.create({data:{workspaceId,id:"store-b",etsyShopId:"test-shop-b"}});
    for(const homeShopId of [shopRecordId,"store-b"]){
      await db.section.create({data:{workspaceId,homeShopId,id:homeShopId,name:homeShopId,code:homeShopId==="store-a"?"AAA":"BBB"}});
      await db.sku.create({data:{workspaceId,id:homeShopId,sectionId:homeShopId,number:1,code:homeShopId,displayName:homeShopId}});
      await db.skuDesign.create({data:{workspaceId,id:homeShopId,skuId:homeShopId,number:1,originalName:"design.png"}});
      await db.skuFile.create({data:{workspaceId,id:homeShopId,skuId:homeShopId,designId:homeShopId,driveFileId:"design-"+homeShopId,
        fileName:"design.png",originalName:"design.png",role:"front",sizeBytes:6,mimeType:"image/png",status:"uploaded"}});
    }
    // A pre-layout shop folder can still be addressed by the original shop ID.
    // Reusing its parent must not create a second shop if a name is now set.
    folderById.set("fixture-folder-2",folder("fixture-folder-2",shopRecordId,["fixture-folder-1"]));
    const upload = new FormData();
    upload.set("action","designs.upload");
    upload.set("record",shopRecordId);
    upload.set("file",new File([Buffer.from("89504e470d0a1a0a0000000d49484452","hex")],"test.png",{type:"image/png"}));
    await mutateAssignedFile(session,shopRecordId,upload);
    assert.deepEqual(created.slice(11).map(f=>[f.name,...f.parents]),[
      [shopRecordId,"fixture-folder-3"],[shopRecordId,"fixture-folder-12"],
    ]);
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
    const {saveDraft,templateDraft}=await import("./template-store");
    const {standard}=await import("./template");
    const {templateParent}=await import("./template-routing");
    const joined=standard.map((v,i)=>({...v,join:i>0}));
    await db.setting.create({data:{workspaceId,key:"ws:"+workspaceId+":drive_template_draft:folder-host",value:JSON.stringify({template:standard,active:joined})}});
    await withAssigned(session,shopRecordId,"designs.upload",async()=>{
      await assert.rejects(templateDraft("folder-host"),/owner required/i);
      await assert.rejects(saveDraft(standard,"stale",true),/owner required/i);
      const id=await templateParent({file_type:"Designs",section:"Autumn"});
      assert.ok(id);
      assert.equal(folderById.get(id)?.name,"Example Prints - Designs - Autumn");
      assert.deepEqual(folderById.get(id)?.parents,["fixture-folder-1"]);
    });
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
