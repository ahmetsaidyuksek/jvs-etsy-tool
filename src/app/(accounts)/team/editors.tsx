"use client";

import {useState} from "react";
import { Button } from "@/components/ui/button";
import { label, permissionName, type Labels } from "@/lib/team/labels";
import { permissions, availablePermissions, effectivePermissions, missingPermissions, type Permission } from "@/lib/team/permissions";
import { includeGroup, summarize, type Scope } from "@/lib/team/scope";
import type {Dashboard} from "@/lib/team/dashboard";
import type { Operation } from "@/lib/team/management";

export const field = "rounded-lg border bg-background px-3 py-2 text-sm min-w-0";
export const card = "rounded-xl border bg-card p-4 space-y-3";
const available = new Set<Permission>(availablePermissions);
type FormProps = {d:Labels;data:Dashboard;review:(value:Operation)=>void;cancel:()=>void};
type Row = Scope[number];
export type Draft = {email:string;rows:Scope};
export const shopName = (data:Dashboard,id:string) => data.shops.find(shop=>shop.id===id)?.name ?? id;
const keyList = (d:Labels, keys:Permission[]) => keys.map(key=>permissionName(d,key)).join(", ") || "—";

function Rights({d,keys,denied=false}:{d:Labels;keys:Permission[];denied?:boolean}) {
  const missing = missingPermissions(keys);
  return <div className="space-y-1 text-xs leading-relaxed">
    <p><b>{d.allowed}</b> · {keyList(d,keys)}</p>
    {!!missing.length && <p className="text-destructive"><b>{d.missing}</b> · {keyList(d,missing)}</p>}
    {denied && <p className="text-muted-foreground"><b>{d.blocked}</b> · {keyList(d,permissions.filter(k=>!keys.includes(k)))}</p>}
  </div>;
}

export function Access({d,data,rows,preview=false}:{d:Labels;data:Dashboard;rows:Scope;preview?:boolean}) {
  return rows.map(row=>{
    const summary = summarize(row,data.templates);
    return <div key={row.shopRecordId} className="border-l-2 border-primary/40 pl-3 space-y-1">
      <p className="font-medium">{shopName(data,row.shopRecordId)} · {data.templates.find(t=>t.id===row.roleId)?.name ?? d.custom}</p>
      <p className="text-xs text-muted-foreground">{summary.expired && d.expired+" · "}{row.expiresAt ? new Date(row.expiresAt).toUTCString() : d.permanent}</p>
      <Rights d={d} keys={summary.keys} denied={preview}/>
    </div>;
  });
}

function Checklist({d,keys,change,row}:{d:Labels;keys:Permission[];change:(key:Permission,value?:boolean)=>void;row?:Row}) {
  const groups = [...new Set(permissions.map(key=>key.split(".")[0]))];
  return <div className="space-y-3">
    <p className="text-muted-foreground text-xs">{d.unavailable}</p>
    {groups.map(group=>{
      const choices=permissions.filter(key=>key.startsWith(group+"."));
      if (!choices.some(key=>available.has(key))) return null;
      return <fieldset key={group} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="font-medium mb-1">{label(d,group)}</legend>
        {choices.filter(key=>available.has(key)).map(key=><label className="flex gap-2 items-center justify-between rounded-lg border px-3 py-2" key={key}>
          {label(d,key.split(".")[1])}
          {row?.roleId ?
            <select className="bg-background text-xs" value={String(row.overrides[key])}
              onChange={e=>change(key,e.target.value==="undefined" ? undefined : e.target.value==="true")}>
              <option value="undefined">{d.inherit} ({keys.includes(key) ? d.allow : d.deny})</option>
              <option value="true">{d.allow}</option><option value="false">{d.deny}</option>
            </select> :
            <input type="checkbox" checked={keys.includes(key)} onChange={e=>change(key,e.target.checked)}/>}
        </label>)}
      </fieldset>;
    })}
    <Rights d={d} keys={keys}/>
  </div>;
}

function localTime(iso:string|null) {
  if(!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function InvitationEditor({d,data,review,cancel,draft}:{draft:Draft}&FormProps) {
  const [rows,setRows] = useState(draft.rows);
  const [email,setEmail] = useState(draft.email);
  const active = data.shops.filter(shop=>!shop.archived);
  const activeIds = new Set(active.map(shop=>shop.id));
  const valid = rows.length>0 && rows.every(row=>activeIds.has(row.shopRecordId) && summarize(row,data.templates).valid);
  function update(row:Row,patch:Partial<Row>) {
    setRows(rows.map(r=>r===row ? {...r,...patch} : r));
  }
  function remove(row:Row) {setRows(rows.filter(r=>r!==row))}
  return <form className={card} onSubmit={event=>{
    event.preventDefault();
    if(valid) review({action:"invite",email,scope:rows});
  }}>
    <h2 className="text-lg font-semibold">{d.invite}</h2>
    <label className="grid gap-1 max-w-lg">{d.email}
      <input type="email" className={field} value={email} required maxLength={254} onChange={e=>setEmail(e.target.value)}/>
    </label>
    {data.groups.length>0 && <>
      <div className="flex flex-wrap gap-2 items-center">
        {d.group}
        {data.groups.map(g=><Button type="button" variant="outline" key={g.id}
          onClick={()=>setRows(includeGroup(rows,g.shopIds.filter(id=>activeIds.has(id))))}>{g.name}</Button>)}
      </div>
      <p className="text-xs text-muted-foreground">{d.snapshot}</p>
    </>}
    {!active.length && <p>{d.noShops}</p>}
    <div className="flex flex-wrap gap-2">
      {active.map(shop=>{
        const row = rows.find(r=>r.shopRecordId===shop.id);
        return <label key={shop.id} className="flex items-center gap-2 border rounded-lg p-2">
          <input type="checkbox" checked={!!row} onChange={()=>row ? remove(row) : setRows(includeGroup(rows,[shop.id]))}/>
          {shop.name}
        </label>;
      })}
    </div>
    {rows.map(row=>{
      const {keys} = summarize(row,data.templates);
      return <article className={card} key={row.shopRecordId}>
        <div className="flex items-center gap-3 flex-wrap">
          <strong>{shopName(data,row.shopRecordId)}</strong>
          {!activeIds.has(row.shopRecordId) && <span>{d.inactive}</span>}
          <Button type="button" variant="outline" size="sm" onClick={()=>remove(row)}>{d.remove}</Button>
        </div>
        <div className="flex gap-3 flex-wrap">
          <label className="grid gap-1">{d.role}
            <select className={field} value={row.roleId || ""} onChange={e=>{
              const role = data.templates.find(t=>t.id===e.target.value);
              update(row,{roleId:role?.id ?? null,roleVersion:role?.updatedAt ?? null,overrides:{}});
            }}>
              <option value="">{d.custom}</option>
              {data.templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1">{d.until}
            <input className={field} type="datetime-local" value={localTime(row.expiresAt)}
              onChange={e=>update(row,{expiresAt:e.target.value ? new Date(e.target.value).toISOString() : null})}/>
          </label>
        </div>
        <Checklist d={d} row={row} keys={keys} change={(key,value)=>{
          const overrides = {...row.overrides};
          if(value===undefined) delete overrides[key];
          else overrides[key]=value;
          update(row,{overrides});
        }}/>
      </article>;
    })}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={!valid}>{d.preview}</Button>
      <Button type="button" variant="outline" onClick={cancel}>{d.cancel}</Button>
    </div>
  </form>;
}

type RoleAction = Extract<Operation,{action:"role"}>;
export function RoleEditor({d,data,review,cancel,initial}:{initial:RoleAction}&FormProps) {
  const [name,setName] = useState(initial.name);
  const [keys,setKeys] = useState(initial.keys);
  const impact = data.members.flatMap(m=>m.rows.filter(row=>initial.id && row.roleId===initial.id).map(row=>JSON.stringify([m.email,row.shopRecordId,JSON.stringify(row.overrides)])));
  return <form className={card} onSubmit={e=>{
    e.preventDefault();
    review({...initial,keys,name,impact});
  }}>
    <label className="grid max-w-md gap-1">{d.name}
      <input required maxLength={60} className={field} value={name} onChange={e=>setName(e.target.value)}/>
    </label>
    <Checklist d={d} keys={keys} change={(key,value)=>setKeys(value ? [...keys,key] : keys.filter(k=>k!==key))}/>
    <div className="flex gap-2">
      <Button disabled={!keys.length || !!missingPermissions(keys).length} type="submit">{d.review}</Button>
      <Button type="button" variant="outline" onClick={cancel}>{d.cancel}</Button>
    </div>
  </form>;
}

export function RoleImpact({d,data,role}:{d:Labels;data:Dashboard;role:RoleAction}) {
  return <>
    <h3>{role.name}</h3>
    <Rights d={d} keys={role.keys}/>
    {role.id && <>
      <strong>{d.impact} · {role.impact.length}</strong>
      {data.members.map(member=>member.rows.filter(row=>row.roleId===role.id).map(row=>{
        const overrides = JSON.stringify(row.overrides);
        const before = summarize(row,data.templates).keys;
        const after = effectivePermissions(JSON.stringify(role.keys),overrides);
        return <div key={member.id+":"+row.shopRecordId}>
          <p>{member.email} · {shopName(data,row.shopRecordId)}</p>
          <p className="text-emerald-700">+ {keyList(d,after.filter(key=>!before.includes(key)))}</p>
          <p className="text-destructive">− {keyList(d,before.filter(key=>!after.includes(key)))}</p>
          <Rights d={d} keys={after}/>
        </div>;
      }))}
      <p>{d.invalidate}</p>
    </>}
  </>;
}
