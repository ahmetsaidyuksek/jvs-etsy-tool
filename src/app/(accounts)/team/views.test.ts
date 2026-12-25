import { test } from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {labels,permissionName} from "@/lib/team/labels";
import {teamUI} from "@/lib/i18n/dictionaries/team-ui";
import {fixedRoles} from "@/lib/team/roles";
import type {Dashboard} from "@/lib/team/dashboard";
import type {Scope} from "@/lib/team/scope";
import {permissions} from "@/lib/team/permissions";
import {InvitationSummary} from "../../invitation/summary";
import {Access,RoleEditor,InvitationEditor,shopTemplates,permissionGroups} from "./editors";
import {TeamHeader,teamHref} from "./navigation";

const data:Dashboard={
  manage:"home",self:"admin-user",selfEmail:"manager@example.test",
  shops:[{id:"home",name:"Local",archived:false},{id:"other",name:"Foreign",archived:false}],
  groups:[],invites:[],members:[],
  templates:[...fixedRoles,
    {id:"role1",name:"Local agent",permissions:"[]",shopRecordId:"home",updatedAt:"2026-11-01T00:00:00.000Z"},
    {id:"role2",name:"Other agent",permissions:"[]",shopRecordId:"other",updatedAt:"2026-11-01T00:00:00.000Z"}],
};
const admin=fixedRoles.find(t=>t.id==="fixed:admin")!;
const rows:Scope=[{shopRecordId:"home",overrides:{},roleId:admin.id,roleVersion:admin.updatedAt,expiresAt:null}];
const noop=()=>{};

test("team tabs and activity link retain the exact managed shop",()=>{
  for(const view of ["members","invitations","roles","online","activity"] as const){
    const target=new URL(teamHref(view,"etsy&2"),"https://local.test");
    assert.equal(target.pathname,view==="online"?"/team/online":"/team");
    assert.equal(target.searchParams.get("manage"),"etsy&2");
    assert.equal(target.searchParams.get("tab"),["members","online"].includes(view)?null:view);
  }
  const output=renderToStaticMarkup(createElement(TeamHeader,{active:"roles",manage:"home",locale:"en",name:"Local"}));
  assert.equal((output.match(/aria-current="page"/g)??[]).length,1);
  assert.ok(output.includes("/team/online?manage=home"));
  assert.ok(!output.includes("tab=shops"));
});

test("role changes retain isolation, fixed Admin and collapsed permission groups",()=>{
  assert.equal(shopTemplates(data,"home").length,fixedRoles.length+1);
  assert.deepEqual(permissionGroups.flatMap(group=>group.choices),[...permissions]);
  for(const locale of Object.keys(labels) as (keyof typeof labels)[]){
    const d=labels[locale];
    const shared={d,data,review:noop,cancel:noop};
    const direct=renderToStaticMarkup(createElement(InvitationEditor,{...shared,draft:{email:"employee@example.test",accountId:"employee",revision:"r",rows}}));
    assert.ok(direct.includes("Local agent"));
    assert.ok(!direct.includes("Other agent") && !direct.includes("Foreign"));
    assert.ok(direct.includes(d.adminHint));
    assert.doesNotMatch(direct,/type="checkbox"|<fieldset|<details/);
    const role=renderToStaticMarkup(createElement(RoleEditor,{...shared,initial:{
      action:"role",id:null,name:"Financial reporting",shopRecordId:"home",version:null,keys:["sales.expenses","sales.cost"],impact:[],
    }}));
    assert.ok(role.includes(d.expenses) && role.includes(d.permissionGroups) && !role.includes("Foreign"));
    assert.equal((role.match(/<details/g)??[]).length,permissionGroups.length);
    assert.doesNotMatch(role,/<details[^>]+open/);
  }
});

test("default member, invitation list and invitation acceptance show shop and role without permission lists",()=>{
  for(const locale of Object.keys(labels) as (keyof typeof labels)[]){
    const d=labels[locale];
    const member=renderToStaticMarkup(createElement(Access,{d,data,rows}));
    const consent=renderToStaticMarkup(createElement(InvitationSummary,{locale,rows,templates:data.templates,shops:[{id:"home",name:"Local",etsyShopId:"123"}]}));
    for(const output of [member,consent]){
      assert.ok(output.includes("Local") && output.includes(admin.name));
      assert.ok(!output.includes(permissionName(d,"sales.expenses")));
      assert.doesNotMatch(output,/<details|<fieldset|sales\.expenses/);
      assert.ok(teamUI[locale].online.length>0);
    }
  }
});
