import {permissions,type Permission} from "./permissions";
import type {Scope,Template} from "./scope";

function fixed(name:string,keys:readonly Permission[]):Template {
  return {id:"fixed:"+name.toLowerCase(),name,fixed:true,shopRecordId:"",
    updatedAt:"2026-12-25T00:00:00.000Z",permissions:JSON.stringify(keys)};
}
export const fixedRoles = [
  fixed("Admin",permissions),
  fixed("Listing",["listings.view","listings.create","listings.edit","profiles.use","profiles.create","profiles.generate","designs.view","mockups.view","resources.use","sections.view","activity.own"]),
  fixed("Designer",["designs.view","designs.folder","designs.upload","designs.download","designs.edit","mockups.view","mockups.edit","mockups.download","resources.use","activity.own"]),
  fixed("Sales",["sales.count","sales.details","sales.buyer","sales.revenue","listings.view","activity.own"]),
  fixed("Finance",["sales.count","sales.details","sales.revenue","sales.cost","sales.profit","sales.export","sales.expenses","activity.own"]),
];
export const fixedRole = (id:string|null)=>fixedRoles.find(t=>t.id===id);
export const reservedName = (name:string)=>["owner",...fixedRoles.map(t=>t.name.toLowerCase())].includes(name.normalize("NFKC").trim().toLowerCase());
export function assignmentData(row:Scope[number]){
  const builtin=fixedRole(row.roleId);
  return {roleId:builtin?null:row.roleId,fixedRole:builtin?.id??null,
    overrides:JSON.stringify(row.overrides),expiresAt:row.expiresAt?new Date(row.expiresAt):null};
}
