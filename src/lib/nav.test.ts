import assert from "node:assert/strict";
import {test} from "node:test";
import {NAV_GROUPS,NAV_ITEMS,isNavActive} from "./nav";
import {buildActionEntries,buildPageEntries} from "@/lib/search/static";
import {DEFAULT_T} from "@/lib/i18n/default-t";

const hrefsOf=(id:string)=>NAV_GROUPS.find(g=>g.id===id)!.items.map(i=>i.href);
test("sidebar contains only retained features and Designs owns the upload entry",()=>{
 assert.deepEqual(NAV_GROUPS.map(g=>g.id),["main","list","designs","product","system"]);
 assert.deepEqual(hrefsOf("main"),["/"]);
 assert.deepEqual(hrefsOf("list"),["/listings","/sales"]);
 assert.deepEqual(hrefsOf("designs"),["/designs","/sections"]);
 assert.equal(NAV_ITEMS.filter(i=>i.href==="/designs").length,1);
 const removed=["/upload-designs","/catalog/trim","/studio/sets","/niches","/ideas","/sections/calendar"];
 for(const item of [...buildPageEntries(DEFAULT_T),...buildActionEntries(DEFAULT_T)])assert.ok(!removed.includes(item.href));
 assert.equal(buildActionEntries(DEFAULT_T).find(a=>a.id==="action:upload")?.href,"/designs?view=upload");
});
test("active menu follows retained routes",()=>{
  assert.equal(isNavActive("/designs/example","/designs"),true);
  assert.equal(isNavActive("/sections/abc","/sections"),true);
  assert.equal(isNavActive("/catalog/models","/catalog"),true);
  assert.equal(isNavActive("/","/"),true);
  assert.equal(isNavActive("/listings","/"),false);
});
