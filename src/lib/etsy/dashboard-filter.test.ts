import assert from "node:assert/strict";
import {test} from "node:test";
import {dashboardFilter,summaryLink} from "./dashboard-filter";

const shops = [{id:"a",name:"A"},{id:"b",name:"B"}];
test("Summary starts at the sidebar selection and supports a local override or all shops",()=>{
  assert.equal(dashboardFilter(shops,"b",undefined).value,"b");
  assert.equal(dashboardFilter(shops,"b","a").value,"a");
  assert.equal(dashboardFilter(shops,"b","all").value,"all");
  assert.equal(dashboardFilter(shops,null,undefined).value,"all");
});
test("Foreign, expired or ambiguous summary IDs never expand a selected shop to all shops",()=>{
  for(const value of ["elsewhere","archived",["all","b"],{},null,""]) {
    assert.equal(dashboardFilter(shops,"a",value).value,"a");
  }
});
test("Switching a summary preserves only its date filter and encodes the ID",()=>{
  const range={from:"2026-01-01",to:"2026-01-23",preset:"custom"};
  assert.equal(summaryLink("a&report=b",range),"/?summary=a%26report%3Db&from=2026-01-01&to=2026-01-23");
  assert.equal(summaryLink("all",{...range,preset:"7"}),"/?summary=all&p=7");
});
