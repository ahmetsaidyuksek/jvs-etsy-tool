import {test} from "node:test";
import assert from "node:assert/strict";
import {move,standard,templateSchema,renderPath} from "./template";

test("A shop is required exactly once, known fields only, and moves preserve level separators",()=>{
  const bad=[[],standard.slice(1),[...standard,standard[0]],[{...standard[0],join:true}],
    [...standard,{field:"owner",join:false}],[{...standard[0],id:"other"}]];
  for(const input of bad)assert.equal(templateSchema.safeParse(input).success,false);
  const items=move(standard,"category",1);
  items[2].join=true;
  const moved=move(items,"file_type",0);
  assert.equal(moved[2].join,true);
  assert.equal(moved[0].field,"file_type");
  assert.equal(moved.length,4);
  assert.ok(templateSchema.safeParse(moved).success);
});
test("Preview and routing use identical levels, skip empty fields and reject unsafe paths",()=>{
  const values={shop_name:"Luna",file_type:"Designs",section:"Christmas"};
  const flat=standard.map((v,i)=>({...v,join:i>0}));
  assert.deepEqual(renderPath(flat,values).groups.map(g=>g.name),["Luna - Designs - Christmas"]);
  assert.deepEqual(renderPath(standard,values).groups.map(g=>g.name),["Luna","Designs","Christmas"]);
  const mixed=flat.map((v,i)=>({...v,join:i===2}));
  assert.deepEqual(renderPath(mixed,values).groups.map(g=>g.name),["Luna","Designs - Christmas"]);
  assert.deepEqual(renderPath(mixed,{...values,file_type:null}).groups.map(g=>g.name),["Luna","Christmas"]);
  for(const name of [null,"","../abc","..","a".repeat(256)])assert.ok(renderPath(flat,{shop_name:name}).invalid);
});
