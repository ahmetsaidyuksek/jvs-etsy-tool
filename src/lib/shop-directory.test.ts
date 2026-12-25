import { test } from "node:test";
import assert from "node:assert/strict";
import { menuSeed,directoryPage,pageSize } from "./shop-directory";

const shops=Array.from({length:2000},(_,i)=>({
  id:"id"+i,name:"Store "+i,etsyShopId:String(30000+i),source:"managed",archivedAt:null,
}));
const groups=[
  {id:"a",name:"West",shopIds:shops.slice(0,500).map(s=>s.id)},
  {id:"b",name:"East",shopIds:shops.slice(400,1000).map(s=>s.id)},
];
const query={term:"",page:0,group:null,favorites:["id20","id1900","foreign"]};
test("large directory sends only current labels then pages active shops, overlapping groups and search",()=>{
  const seed=menuSeed(shops,groups,false,"id800");
  assert.ok(seed.remote);
  assert.deepEqual(seed.shops.map(s=>s.id),["id800"]);
  assert.equal(seed.groups.length,0);
  assert.deepEqual(menuSeed(shops,groups,false,"all","a").groups,[{id:"a",name:"West",shopIds:[]}]);
  const index=directoryPage(shops,groups,query);
  assert.deepEqual(index.pinned.map(s=>s.id),["id20","id1900"]);
  assert.equal(index.total,1000);
  assert.equal(directoryPage(shops,groups,{...query,term:"west"}).total,500);
  assert.equal(index.shops.length,pageSize);
  assert.equal(index.shops[0].id,"id1000");
  assert.equal(index.more,true);
  assert.ok(!JSON.stringify(index).includes("shopIds"));
  const items=Array.from({length:10},(_,page)=>directoryPage(shops,groups,{...query,group:"b",page})).flatMap(r=>r.shops);
  assert.deepEqual(items.map(s=>s.id),groups[1].shopIds);
  assert.equal(directoryPage(shops,groups,{...query,group:"foreign"}).total,0);
  assert.equal(directoryPage(shops,groups,{...query,term:"STORE 1899"}).shops[0].id,"id1899");
  assert.equal(directoryPage(shops,groups,{...query,term:"31899"}).shops[0].id,"id1899");
});

test("small menus exclude archived and unavailable legacy stores without a network round trip",()=>{
  const seed=menuSeed([shops[0],{...shops[1],archivedAt:new Date()},{...shops[2],source:"legacy"}],[],false,"all");
  assert.equal(seed.remote,false);
  assert.deepEqual(seed.shops,[{id:"id0",name:"Store 0",etsyShopId:"30000"}]);
});
