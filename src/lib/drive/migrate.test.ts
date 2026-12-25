import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import {test} from "node:test";
import {FOLDER_MIME} from "./client";
import {oldLocation} from "./migrate";

test("migration verifies ancestors, shop identity, Drive permissions and idempotency",async()=>{
  const file={id:"item",name:"Print.png",feature:"Mockups" as const,shopId:"shop",folder:false};
  const props={ownedByMe:true,shared:false,trashed:false,capabilities:{canMoveItemWithinDrive:true}};
  const dirs=[
    ["source","Blank Mockups","category"],["category","Apparel","home"],
    ["home","Store A","shops"],["shops","Shops","root"],
    ["outside","Blank Mockups","unrelated"],["unrelated","Other","different-root"],
  ];
  const run=(parent:string,home="home",overrides={})=>oldLocation(file,"root","target",home,async id=>{
    if(id==="item")return {...props,id,name:"Print.png",mimeType:"image/png",parents:[parent],...overrides};
    const row=dirs.find(r=>r[0]===id);
    return {...props,id,name:row?.[1]??"",mimeType:FOLDER_MIME,parents:row?[row[2]]:[]};
  });
  assert.equal(await run("target"),"current");
  assert.equal(await run("source","other"),null);
  assert.equal(await run("outside"),null);
  assert.equal(await run("source","home",{shared:true}),null);
  assert.equal(await run("source","home",{ownedByMe:false}),null);
  assert.equal(await run("source","home",{mimeType:"application/vnd.google-apps.shortcut"}),null);
  assert.equal(await run("source","home",{capabilities:{canMoveItemWithinDrive:false}}),null);
  const old=await run("source");
  assert.ok(old&&old!=="current");
  assert.equal(old.from,"Shops / Store A / Apparel / Blank Mockups");
});
