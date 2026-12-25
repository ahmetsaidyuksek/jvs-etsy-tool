"use client";

import {ChevronRight} from "lucide-react";
import {useState} from "react";
import { Button } from "@/components/ui/button";
import { label, permissionName, type Labels } from "@/lib/team/labels";
import { permissions, availablePermissions, effectivePermissions, missingPermissions, type Permission } from "@/lib/team/permissions";
import { includeGroup, summarize, type Scope, type Template } from "@/lib/team/scope";
import { fixedRoles,reservedName } from "@/lib/team/roles";
import type {Dashboard} from "@/lib/team/dashboard";
import type { Operation } from "@/lib/team/management";

export const field = "rounded-lg border bg-background px-3 py-2 text-sm min-w-0";
export const card = "rounded-xl border bg-card p-4 space-y-3";
const available = new Set<Permission>(availablePermissions);
type FormProps = {d:Labels;data:Dashboard;review:(value:Operation)=>void;cancel:()=>void};
type Row = Scope[number];
export type Draft = {email:string;rows:Scope;accountId?:string;revision?:string};
export const isFixed=(template:Template)=>template.fixed===true;
export const activeShops=(data:Dashboard)=>data.shops.filter(s=>!s.archived && (!data.manage || s.id===data.manage));
export function shopTemplates(data:Dashboard,shopRecordId:string) {
  return data.templates.filter(t=>isFixed(t) || t.shopRecordId===shopRecordId);
}
function currentTemplate(data:Dashboard,row:Row) {
  return shopTemplates(data,row.shopRecordId).find(t=>t.id===row.roleId);
}
export function roleMembers(data:Dashboard,id:string,shopRecordId:string) {
  return data.members.filter(m=>m.rows.some(row=>row.roleId===id && row.shopRecordId===shopRecordId));
}
const isAdmin=(row:Row)=>row.roleId==="fixed:admin";
export const shopName = (data:Dashboard,id:string) => data.shops.find(shop=>shop.id===id)?.name ?? id;
const keyList = (d:Labels, keys:Permission[]) => keys.map(key=>permissionName(d,key)).join(", ") || "—";

export const permissionGroups = Array.from(new Set(permissions.map(key=>key.split(".")[0]))).map(id=>({
  id, choices:permissions.filter(key=>key.startsWith(id+".") && available.has(key)),
})).filter(group=>group.choices.length);

export function PermissionSummary({d,keys}:{d:Labels;keys:Permission[]}) {
  return <dl className="grid gap-3 pt-2 md:grid-cols-2">
    {permissionGroups.map(group=>{
      const on=group.choices.filter(k=>keys.includes(k));
      if(!on.length)return null;
      return <div key={group.id} className="min-w-0">
        <dt className="text-sm font-medium">{label(d,group.id)}</dt>
        <dd className="mt-1 text-xs leading-5 text-muted-foreground">
          {on.map(k=>permissionName(d,k).split(" · ").slice(1).join(" · ")).join(", ")}
        </dd>
      </div>;
    })}
  </dl>;
}

function Rights({d,keys,denied=false}:{d:Labels;keys:Permission[];denied?:boolean}) {
  const missing=missingPermissions(keys);
  return <>
    {!!missing.length && <p role="alert" className="text-destructive"><b>{d.missing}</b> · {keyList(d,missing)}</p>}
    <details className="rounded-lg bg-muted/40 px-3 py-2">
      <summary className="cursor-pointer font-medium">{d.allowed} · {keys.length}</summary>
      <PermissionSummary d={d} keys={keys}/>
    </details>
    {denied && <details className="rounded-lg bg-muted/40 px-3 py-2">
      <summary className="cursor-pointer text-muted-foreground">{d.blocked} · {permissions.length-keys.length}</summary>
      <PermissionSummary d={d} keys={permissions.filter(k=>!keys.includes(k))}/>
    </details>}
  </>;
}

export function Access({d,data,rows,preview=false}:{d:Labels;data:Dashboard;rows:Scope;preview?:boolean}) {
  return rows.map(row=>{
    const role=currentTemplate(data,row);
    const expiry=row.expiresAt && new Date(row.expiresAt);
    return <div key={row.shopRecordId} className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-words font-medium">{shopName(data,row.shopRecordId)}</span>
        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium break-all">{role?.name ?? (row.roleId ? d.outdated : d.custom)}</span>
        {expiry && <time dateTime={row.expiresAt!} className="text-xs text-muted-foreground">{+expiry<=Date.now() && d.expired+" · "}{expiry.toUTCString()}</time>}
      </div>
      {preview && <>
        {!expiry && <p className="text-xs text-muted-foreground">{d.permanent}</p>}
        {isAdmin(row) && <p className="text-sm">{d.adminHint}</p>}
        {!!Object.keys(row.overrides).length && <p className="text-xs">{d.overrideCount} · {Object.keys(row.overrides).length}</p>}
        <Rights d={d} keys={summarize(row,shopTemplates(data,row.shopRecordId)).keys} denied/>
      </>}
    </div>;
  });
}

function Checklist({d,keys,change,row,base=[]}:{d:Labels;keys:Permission[];base?:Permission[];change:(key:Permission,value?:boolean)=>void;row?:Row}) {
  const missing=missingPermissions(keys);
  if(row?.roleId?.startsWith("fixed:"))return isAdmin(row) ? <p className="rounded-lg bg-muted/40 p-3 text-xs">{d.adminHint}</p> : null;
  return <div className="space-y-3">
    {row?.roleId && <p className="text-muted-foreground text-xs">{d.overrideHint}</p>}
    {!!missing.length && <p role="alert" className="text-destructive"><strong>{d.missing}</strong> · {keyList(d,missing)}</p>}
    <div className="divide-y rounded-xl border bg-background">
      {permissionGroups.map(({id,choices})=>{
        const enabled=choices.filter(key=>keys.includes(key)).length;
        return <details key={id} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-medium hover:bg-muted/40">
            <span className="flex items-center gap-2">
              <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90"/>
              {label(d,id)}
            </span>
            <span className={enabled ? "text-primary tabular-nums" : "text-muted-foreground tabular-nums"}>{enabled} / {choices.length}</span>
          </summary>
          <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
            {choices.map(key=><label key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2.5">
              <span>{permissionName(d,key).split(" · ").slice(1).join(" · ")}</span>
              {row?.roleId ?
                <select className="max-w-full rounded-md border bg-background px-2 py-1.5 text-xs" value={String(row.overrides[key])}
                  onChange={e=>change(key,e.target.value==="undefined" ? undefined : e.target.value==="true")}>
                  <option value="undefined">{d.inherit} ({base.includes(key) ? d.allow : d.deny})</option>
                  <option value="true">{d.allow}</option><option value="false">{d.deny}</option>
                </select> :
                <input className="size-4 accent-primary" type="checkbox" checked={keys.includes(key)} onChange={e=>change(key,e.target.checked)}/>}
            </label>)}
          </div>
        </details>;
      })}
    </div>
  </div>;
}

function localTime(iso:string|null) {
  if(!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function InvitationEditor({d,data,review,cancel,draft}:{draft:Draft}&FormProps) {
  const [rows,setRows] = useState(draft.rows);
  const direct=!!draft.accountId;
  const [individual,setIndividual]=useState(new Set<string>());
  const [search,setSearch]=useState("");
  const [email,setEmail] = useState(draft.email);
  const active = activeShops(data);
  const activeIds = new Set(active.map(shop=>shop.id));
  const matching=active.filter(shop=>shop.name.toLowerCase().includes(search.trim().toLowerCase()));
  const selfInvite=!direct && email.trim().toLowerCase()===data.selfEmail.toLowerCase();
  const valid = !selfInvite && rows.length>0 && rows.every(row=>activeIds.has(row.shopRecordId) &&
    summarize(row,shopTemplates(data,row.shopRecordId)).valid && (!isAdmin(row) || !Object.keys(row.overrides).length));
  function update(row:Row,patch:Partial<Row>) {
    setRows(rows.map(r=>r===row ? {...r,...patch} : r));
  }
  function remove(row:Row) {setRows(rows.filter(r=>r!==row))}
  return <form className={card} onSubmit={event=>{
    event.preventDefault();
    if(!valid)return;
    if(draft.accountId && draft.revision && rows.length===1){
      review({action:"assign",accountId:draft.accountId,revision:draft.revision,row:rows[0]});
    }else if(!direct) review({action:"invite",email,scope:rows});
  }}>
    <h2 className="text-lg font-semibold">{direct ? d.changeRole : d.invite}</h2>
    {direct && <p className="text-muted-foreground">{d.immediate}</p>}
    <label className="grid gap-1 max-w-lg">{d.email}
      <input type="email" className={field} value={email} readOnly={direct} required maxLength={254} onChange={e=>setEmail(e.target.value)}/>
    </label>
    {selfInvite && <p role="alert" className="text-destructive">{d.selfLock}</p>}
    {!direct && !data.manage && <h3 className="border-t pt-4 font-semibold">{d.stepShop}</h3>}
    {!direct && !data.manage && data.groups.length>0 && <>
      <div className="flex flex-wrap gap-2 items-center">
        {d.group}
        {data.groups.map(g=><Button type="button" variant="outline" key={g.id}
          onClick={()=>setRows(includeGroup(rows,g.shopIds.filter(id=>activeIds.has(id))))}>{g.name}</Button>)}
      </div>
      <p className="text-xs text-muted-foreground">{d.snapshot}</p>
    </>}
    {!active.length && <p>{d.noShops}</p>}
    {!direct && !data.manage && active.length>8 && <input className={field+" w-full max-w-lg"} type="search" aria-label={d.shops} placeholder={d.shops} value={search} onChange={e=>setSearch(e.target.value)}/>}
    {!direct && !data.manage && <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
      {matching.map(shop=>{
        const row = rows.find(r=>r.shopRecordId===shop.id);
        return <label key={shop.id} className="flex min-w-0 cursor-pointer items-center gap-2 break-words rounded-lg border p-2 has-checked:border-primary has-checked:bg-primary/5">
          <input type="checkbox" checked={!!row} onChange={()=>row ? remove(row) : setRows(includeGroup(rows,[shop.id]))}/>
          {shop.name}
        </label>;
      })}
    </div>}
    {!!rows.length && !direct && <h3 className="pt-2 font-semibold">{d.stepRole}</h3>}
    {rows.map(row=>{
      const templates=shopTemplates(data,row.shopRecordId);
      const role=currentTemplate(data,row);
      const {keys,expired} = summarize(row,templates);
      const custom=!row.roleId && (individual.has(row.shopRecordId) || Object.keys(row.overrides).length>0);
      const needsRole=!row.roleId && !custom;
      return <article className="space-y-3 rounded-xl border bg-muted/20 p-4" key={row.shopRecordId}>
        <div className="flex items-center gap-3 flex-wrap">
          <strong>{shopName(data,row.shopRecordId)}</strong>
          {!activeIds.has(row.shopRecordId) && <span>{d.inactive}</span>}
          {!direct && !data.manage && <Button type="button" variant="outline" size="sm" onClick={()=>remove(row)}>{d.remove}</Button>}
        </div>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <label className="grid gap-1">{d.role}
            <select className={field} value={needsRole?"~pick":role?.id ?? row.roleId ?? ""} onChange={e=>{
              const selected = templates.find(t=>t.id===e.target.value);
              if(!selected)setIndividual(previous=>new Set(previous).add(row.shopRecordId));
              const reset=selected?.fixed || role?.fixed;
              update(row,{roleId:selected?.id ?? null,roleVersion:selected?.updatedAt ?? null,overrides:reset ? {} : row.overrides});
            }}>
              {row.roleId && !role && <option value={row.roleId} disabled>{d.outdated}</option>}
              <option value="~pick" disabled>{d.selectTemplate}</option>
              <option value="">{d.customChoice}</option>
              <optgroup label={d.fixedRoles}>
                {templates.filter(isFixed).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
              {templates.some(t=>!isFixed(t)) && <optgroup label={d.shopRoles}>
                {templates.filter(t=>!isFixed(t)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>}
            </select>
          </label>
          <label className="grid gap-1">{d.until}
            <input className={field} type="datetime-local" value={localTime(row.expiresAt)}
              onChange={e=>update(row,{expiresAt:e.target.value ? new Date(e.target.value).toISOString() : null})}/>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{d.expiryOptional}</p>
        {Object.keys(row.overrides).length>0 && <p className="text-xs text-muted-foreground">{d.roleChangeWarning}</p>}
        {row.roleId && (!role || role.updatedAt!==row.roleVersion) && <p role="alert" className="text-destructive">{d.outdated}</p>}
        {expired && <p role="alert" className="text-destructive">{d.expiredLabel}</p>}
        {!keys.length && <p className="text-muted-foreground">{d.chooseRole}</p>}
        {role?.fixed && <p className="text-xs text-muted-foreground">{isAdmin(row)?d.adminHint:d.roleLocked}</p>}
        {!needsRole && !role?.fixed && <details key={row.roleId ?? "custom"} open={custom}>
          <summary className="cursor-pointer py-2 font-medium">{d.individual} · {Object.keys(row.overrides).length}</summary>
          <Checklist d={d} row={row} base={effectivePermissions(role?.permissions ?? "[]","{}")} keys={keys} change={(key,value)=>{
          const overrides = {...row.overrides};
          if(value===undefined) delete overrides[key];
          else overrides[key]=value;
          update(row,{overrides});
        }}/>
        </details>}
      </article>;
    })}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={!valid}>{direct ? d.review : d.preview}</Button>
      <Button type="button" variant="outline" onClick={cancel}>{d.cancel}</Button>
    </div>
  </form>;
}

type RoleAction = Extract<Operation,{action:"role"}>;
export function RoleEditor({d,data,review,cancel,initial}:{initial:RoleAction}&FormProps) {
  const [name,setName] = useState(initial.name);
  const [shopRecordId,setShopRecordId] = useState(initial.shopRecordId);
  const active = activeShops(data);
  const [keys,setKeys] = useState(initial.keys);
  const reserved=reservedName(name);
  const duplicate=data.templates.some(t=>!isFixed(t) && t.shopRecordId===shopRecordId && t.id!==initial.id &&
    t.name.trim().toLowerCase()===name.trim().toLowerCase());
  const impact = data.members.flatMap(m=>m.rows.filter(row=>initial.id && row.roleId===initial.id && row.shopRecordId===shopRecordId).map(row=>JSON.stringify([m.email,row.shopRecordId,JSON.stringify(row.overrides)])));
  return <form className={card} onSubmit={e=>{
    e.preventDefault();
    if(reserved || duplicate || !active.some(shop=>shop.id===shopRecordId))return;
    review({...initial,keys,name:name.trim(),impact,shopRecordId});
  }}>
    <h2 className="text-lg font-semibold">{initial.id ? d.edit+" · "+initial.name : d.newRole}</h2>
    <p className="text-muted-foreground">{d.shopHint}</p>
    <label className="grid max-w-md gap-1">{d.roleShop}
      <select required className={field} disabled={!!initial.id || !!data.manage} value={shopRecordId} onChange={e=>setShopRecordId(e.target.value)}>
        <option value="">{d.pickShop}</option>
        {active.map(shop=><option value={shop.id} key={shop.id}>{shop.name}</option>)}
      </select>
    </label>
    {!initial.id && !initial.name && <label className="grid max-w-md gap-1">{d.fromTemplate}
      <select className={field} defaultValue="" onChange={e=>{
        const selected=fixedRoles.find(t=>t.id===e.target.value);
        setKeys(selected?effectivePermissions(selected.permissions,"{}"):[]);
      }}>
        <option value="">{d.fromScratch}</option>
        {fixedRoles.filter(t=>t.id!=="fixed:admin").map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>}
    <label className="grid max-w-md gap-1">{d.name}
      <input required maxLength={60} className={field} value={name} onChange={e=>setName(e.target.value)}/>
    </label>
    {(reserved||duplicate) && <p role="alert" className="text-destructive">{d.roleNameConflict}</p>}
    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      <strong className="mr-auto">{d.permissionGroups} · {keys.length}</strong>
      <Button type="button" size="sm" variant="outline" onClick={()=>setKeys([...availablePermissions])}>{d.selectAll}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={()=>setKeys([])}>{d.clearAll}</Button>
    </div>
    <Checklist d={d} keys={keys} change={(key,value)=>setKeys(value ? [...keys,key] : keys.filter(k=>k!==key))}/>
    <div className="flex gap-2">
      <Button disabled={reserved || duplicate || !name.trim() || !active.some(shop=>shop.id===shopRecordId) || !keys.length || !!missingPermissions(keys).length} type="submit">{d.review}</Button>
      <Button type="button" variant="outline" onClick={cancel}>{d.cancel}</Button>
    </div>
  </form>;
}

export function RoleImpact({d,data,role}:{d:Labels;data:Dashboard;role:RoleAction}) {
  return <>
    <h3 className="font-semibold">{role.name} · {shopName(data,role.shopRecordId)}</h3>
    <Rights d={d} keys={role.keys}/>
    {role.id && <>
      <strong>{d.impact} · {role.impact.length}</strong>
      {data.members.map(member=>member.rows.filter(row=>row.roleId===role.id && row.shopRecordId===role.shopRecordId).map(row=>{
        const overrides = JSON.stringify(row.overrides);
        const before = summarize(row,shopTemplates(data,row.shopRecordId)).keys;
        const after = effectivePermissions(JSON.stringify(role.keys),overrides);
        return <div key={member.id+":"+row.shopRecordId}>
          <p>{member.email} · {shopName(data,row.shopRecordId)}</p>
          <p className="text-emerald-700">+ {keyList(d,after.filter(key=>!before.includes(key)))}</p>
          <p className="text-destructive">− {keyList(d,before.filter(key=>!after.includes(key)))}</p>
          <Rights d={d} keys={after}/>
        </div>;
      }))}
      <p>{d.kept} {d.invalidate}</p>
    </>}
  </>;
}
