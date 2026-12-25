import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedBusinessScope,inBusinessScope } from "../../test-support/business-test";
import { createScratchDb } from "../../test-support/scratch-db";

test("owner folder setup is repeatable, checks are read-only and only the reviewed plan can repair folders",async()=>{
  const scratch=await createScratchDb();
  const old={DATABASE_URL:process.env.DATABASE_URL,VERCEL_ENV:process.env.VERCEL_ENV,SESSION_SECRET:process.env.SESSION_SECRET};
  const fetch=globalThis.fetch;
  process.env.DATABASE_URL=scratch.url;
  delete process.env.VERCEL_ENV;
  process.env.SESSION_SECRET="drive-layout-test-only-session-secret";
  try{
    await seedBusinessScope();
    const {platformPrisma:db}=await import("../db");
    const {saveGoogleConnection,setRootFolder}=await import("./connection");
    const {initializeTree,inspectTree,repairTree}=await import("./tree");
    const {locate}=await import("./layout");
    const {FOLDER_MIME}=await import("./client");
    type Row={id:string;name:string;parents:string[];mimeType:string;appProperties?:Record<string,string>};
    const root="fixture-root";
    const rows:Row[]=[{id:root,name:"Root",parents:[],mimeType:FOLDER_MIME}];
    let writes=0;
    globalThis.fetch=async(input,init)=>{
      const url=new URL(String(input)),q=url.searchParams.get("q");
      if(q)return Response.json({files:rows.filter(r=>q.includes("'"+r.parents[0]+"' in parents")&&(!q.includes("name=")||q.includes("name='"+r.name+"'")))});
      if(init?.method==="POST"){
        const data=JSON.parse(String(init.body));
        const folder={...data,id:"folder-test-"+(++writes)};
        rows.push(folder);
        return Response.json(folder);
      }
      const row=rows.find(r=>r.id===url.pathname.split("/").at(-1));
      if(!row)return new Response(null,{status:404});
      if(init?.method==="PATCH"){
        writes++;
        Object.assign(row,JSON.parse(String(init.body)));
      }
      return Response.json({...row,ownedByMe:true,shared:false,trashed:false,capabilities:{canRename:true,canAddChildren:true}});
    };
    await inBusinessScope(async()=>{
      await saveGoogleConnection({email:null,accessToken:"fixture",refreshToken:"unused",expiresInSec:3600,scopes:"test"});
      await setRootFolder(root,"Root");
      const {templateDraft,saveDraft}=await import("./template-store");
      const {standard,move}=await import("./template");
      const draft=await templateDraft(root);
      await assert.rejects(saveDraft([],draft.revision));
      const changed=await saveDraft(move(standard,"section",0),draft.revision);
      assert.equal((await templateDraft(root)).template[0].field,"section");
      await assert.rejects(saveDraft(standard,draft.revision),/stale/);
      await setRootFolder("another-root","Other");
      assert.deepEqual((await templateDraft("another-root")).template,standard);
      await assert.rejects(saveDraft(standard,changed.revision),/stale/);
      await setRootFolder(root,"Root");
      await saveDraft(standard,changed.revision);
      assert.equal(writes,0);
      await initializeTree();
      assert.equal(writes,11);
      await initializeTree();
      const ready=await inspectTree();
      assert.equal(writes,11);
      const first=ready.nodes[0].children[0];
      assert.equal(first.name,"Scratch");
      assert.ok(first.children.every(c=>c.status==="ready"));
      assert.equal(ready.nodes[1].children.length,4);
      await db.authWorkspaceShop.create({data:{id:"second",workspaceId:"owner",name:"Second",etsyShopId:"99"}});
      await initializeTree("99");
      assert.equal(writes,15);
      const shop=rows.find(r=>r.id===first.id)!;
      await db.authWorkspaceShop.update({where:{id:"scratch-shop"},data:{name:"Updated"}});
      await initializeTree("9");
      assert.equal(shop.name,"Updated");
      assert.equal(writes,16);
      shop.name="scratch-shop";
      delete shop.appProperties;
      rows.splice(rows.findIndex(r=>r.id===first.children[0].id),1);
      const plan=await inspectTree();
      assert.equal(writes,16);
      const legacy=plan.nodes[0].children.find(c=>c.id===first.id)!;
      assert.equal(legacy.status,"rename");
      assert.equal(legacy.children[0].status,"missing");
      await assert.rejects(repairTree(ready.revision),/stale/);
      assert.equal(writes,16);
      await repairTree(plan.revision);
      assert.equal(writes,18);
      assert.equal(shop.name,"Updated");
      assert.ok(shop.appProperties);
      const {editDestination}=await import("./folder-editor");
      const {ensureDesignsFolder}=await import("./feature-folders");
      const select=async()=>{
        const {nodes,revision}=await inspectTree();
        const designs=nodes[0].children.find(n=>n.id===shop.id)!.children[0];
        return {slot:designs.slot!,revision};
      };
      const original=await ensureDesignsFolder();
      const initial=await select();
      await assert.rejects(editDestination({...initial,mode:"rename",value:"Profiles"}),/conflict/);
      await editDestination({...initial,mode:"rename",value:"Artwork"});
      assert.equal(await ensureDesignsFolder(),original);
      assert.equal(rows.find(f=>f.id===original)?.name,"Artwork");
      await assert.rejects(editDestination({...initial,mode:"reset",value:""}),/stale/);
      await editDestination({...await select(),mode:"reset",value:""});
      assert.equal(rows.find(f=>f.id===original)?.name,"Designs");
      await assert.rejects(editDestination({...await select(),mode:"choose",value:ready.nodes[1].id}));
      rows.push({id:"branch-parent",name:"Custom",mimeType:FOLDER_MIME,parents:[shop.id]});
      const chosen={id:"custom-folder",name:"Print files",parents:["branch-parent"],mimeType:FOLDER_MIME};
      rows.push(chosen);
      await editDestination({...await select(),mode:"choose",value:chosen.id});
      assert.equal(await ensureDesignsFolder(),chosen.id);
      await initializeTree();
      assert.equal(await ensureDesignsFolder(),chosen.id);
      chosen.parents=[ready.nodes[1].id!];
      await assert.rejects(ensureDesignsFolder());
      await editDestination({...await select(),mode:"reset",value:""});
      assert.equal(await ensureDesignsFolder(),original);
      assert.equal(locate([shop,{...shop,id:"other"}],"Updated"),"conflict");
      assert.equal(locate([shop],"Updated",{marker:"another-tenant",id:"other"}),"conflict");
    });
  }finally{
    globalThis.fetch=fetch;
    scratch.cleanup();
    for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;
  }
});
