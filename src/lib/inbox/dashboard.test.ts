import assert from "node:assert/strict";
import {test} from "node:test";
import {dashboardTasks} from "./dashboard";

test("empty dashboard stays clear and setup fixes do not require a selected shop",()=>{
  const connected={legacy:false,driveConnected:true,root:true,hasShops:true};
  assert.deepEqual(dashboardTasks(null,connected),[]);
  const items=dashboardTasks(null,{...connected,driveConnected:false,hasShops:false});
  assert.deepEqual(items.map(t=>t.taskKey),["etsyDisconnected","driveDisconnected"]);
  assert.equal(items[0].href,"/shops?view=manage");
  assert.match(items[1].href,/drive/);
  assert.deepEqual(dashboardTasks(null,{...connected,root:false}).map(t=>t.taskKey),["driveNoRoot"]);
});
