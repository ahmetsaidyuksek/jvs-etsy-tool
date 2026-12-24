"use client";

import {useState,useTransition} from "react";
import { Button } from "@/components/ui/button";
import {labels,label,permissionName} from "@/lib/team/labels";
import type { Dashboard } from "@/lib/team/dashboard";
import type { Operation } from "@/lib/team/management";
import {effectivePermissions} from "@/lib/team/permissions";
import {includeGroup,type Template} from "@/lib/team/scope";
import { Access,InvitationEditor,RoleEditor,RoleImpact,card,field,shopName,type Draft } from "./editors";
import { updateTeam } from "./actions";

const tabs = ["members","shops","roles","invitations","activity"] as const;
type Tab = typeof tabs[number];
type Role = Extract<Operation,{action:"role"}>;
const actions = "flex flex-wrap items-center gap-2";

export function Team({data,locale}:{data:Dashboard;locale:keyof typeof labels}) {
  const d = labels[locale];
  const {members,shops,templates,invites,events} = data;
  const [tab,setTab] = useState<Tab>("members");
  const [status,setStatus] = useState("");
  const [draft,setDraft] = useState<Draft>();
  const [role,setRole] = useState<Role>();
  const [proposal,setProposal] = useState<Operation>();
  const [outcome,setOutcome] = useState("");
  const [pending,start] = useTransition();
  const [filter,setFilter] = useState("");
  const date = (iso:string)=>new Date(iso).toLocaleString(locale,{timeZone:"UTC"})+" UTC";
  function review(value:Operation) {
    setProposal(value);
    setOutcome("");
    window.scrollTo(0,0);
  }
  function clear() {
    setProposal(undefined);
    setRole(undefined);
    setDraft(undefined);
    setOutcome("");
  }
  function invite(email="",rows=includeGroup([],[])) {
    clear();
    setDraft({email,rows});
    window.scrollTo(0,0);
  }
  function edit(template?:Template,copy=false) {
    clear();
    setRole({action:"role",id:copy ? null : template?.id ?? null,version:copy ? null : template?.updatedAt ?? null,
      name:template ? template.name+(copy ? " · "+d.copy : "") : "",
      keys:effectivePermissions(template?.permissions ?? "[]","{}"),impact:[],
    });
    window.scrollTo(0,0);
  }
  function submit(form:FormData) {
    if(!proposal || pending) return;
    start(async()=>{
      const result = await updateTeam(proposal,String(form.get("code"))).catch(()=>"error");
      if(result==="sent" || result==="ok") {
        clear();
        if(proposal.action==="invite") {setTab("invitations");setStatus("")}
      }
      setOutcome(result);
    });
  }
  const message=outcome && <p role="status" className={["ok","sent"].includes(outcome) ? "text-emerald-700" : "text-destructive"}>{label(d,outcome)}</p>;
  if(proposal) return <form className={card} action={submit}>
    <h2 className="text-lg font-semibold">{proposal.action==="invite" ? d.preview : label(d,proposal.action)}</h2>
    {proposal.action==="invite" && <>
      <strong>{proposal.email}</strong>
      <Access d={d} data={data} rows={proposal.scope} preview/>
      <p className="text-muted-foreground">{d.newest} {d.retry}</p>
    </>}
    {proposal.action==="role" && <RoleImpact d={d} data={data} role={proposal}/>}
    {proposal.action==="revoke" && <p>{invites.find(i=>i.id===proposal.id)?.email}</p>}
    {"accountId" in proposal && <p>{members.find(m=>m.id===proposal.accountId)?.email}</p>}
    {proposal.action==="remove" && <p>{shopName(data,proposal.shopRecordId)}</p>}
    <label className="grid gap-1 max-w-xs">{d.code}
      <input name="code" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className={field}/>
    </label>
    {message}
    <div className={actions}>
      <Button type="submit" disabled={pending}>{proposal.action==="invite" ? d.send : d.confirm}</Button>
      <Button type="button" disabled={pending} variant="outline" onClick={()=>{setProposal(undefined);setOutcome("")}}>{d.edit}</Button>
      <Button type="button" disabled={pending} variant="ghost" onClick={clear}>{d.cancel}</Button>
    </div>
  </form>;

  const props = {d,data,review,cancel:clear};
  const matching = invites.filter(i=>!status || i.status===status);
  return <>
    <div className="flex items-center justify-between flex-wrap gap-2">
      <nav className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {tabs.map(key=><Button key={key} size="sm" aria-pressed={tab===key} variant={tab===key ? "outline" : "ghost"} onClick={()=>{clear();setTab(key)}}>{d[key]}</Button>)}
      </nav>
      <Button onClick={()=>invite()}>{d.invite}</Button>
    </div>
    {message}
    {draft ? <InvitationEditor {...props} draft={draft}/> : role ? <RoleEditor {...props} initial={role}/> : <>
      {tab==="members" && <>
        {!members.length && <p className={card}>{d.empty}</p>}
        {members.map(m=><article key={m.id} className={card}>
          <div className={actions}>
            <h2 className="mr-auto font-semibold break-all">{m.email} {m.suspended && " · "+d.suspended}</h2>
            {!m.suspended && <Button size="sm" onClick={()=>invite(m.email,m.rows)}>{d.assign}</Button>}
            <Button size="sm" variant="outline" onClick={()=>review({action:m.suspended ? "resume" : "suspend",accountId:m.id})}>{m.suspended ? d.resume : d.suspend}</Button>
            <Button size="sm" variant="ghost" onClick={()=>review({action:"disconnect",accountId:m.id})}>{d.disconnect}</Button>
          </div>
          {m.rows.map(row=><div key={row.shopRecordId} className="flex items-start justify-between gap-3 flex-wrap border-t pt-3">
            <div className="flex-1 min-w-56"><Access d={d} data={data} rows={[row]}/></div>
            <Button size="sm" variant="outline" onClick={()=>review({action:"remove",accountId:m.id,shopRecordId:row.shopRecordId})}>{d.remove}</Button>
          </div>)}
        </article>)}
      </>}
      {tab==="shops" && <>
        {!shops.length && <p className={card}>{d.noShops}</p>}
        {shops.map(shop=><article key={shop.id} className={card}>
          <div className={actions}>
            <h2 className="mr-auto font-semibold">{shop.name} {shop.archived && d.inactive}</h2>
            {!shop.archived && <Button size="sm" variant="outline" onClick={()=>invite("",includeGroup([],[shop.id]))}>{d.invite}</Button>}
          </div>
          {members.filter(m=>m.rows.some(row=>row.shopRecordId===shop.id)).map(member=><div key={member.id} className="grid gap-2 border-t pt-3">
            <div className={actions}>
              <strong>{member.email} {member.suspended && d.suspended}</strong>
              {!member.suspended && !shop.archived && <Button size="sm" variant="outline" onClick={()=>invite(member.email,member.rows.filter(row=>row.shopRecordId===shop.id))}>{d.assign}</Button>}
            </div>
            <Access d={d} data={data} rows={member.rows.filter(row=>row.shopRecordId===shop.id)}/>
          </div>)}
        </article>)}
      </>}
      {tab==="roles" && <>
        <Button onClick={()=>edit()}>{d.newRole}</Button>
        {templates.map(t=><article key={t.id} className={card}>
          <div className={actions}><h2 className="mr-auto font-semibold">{t.name}</h2>
            <Button variant="outline" size="sm" onClick={()=>edit(t)}>{d.edit}</Button>
            <Button variant="outline" size="sm" onClick={()=>edit(t,true)}>{d.copy}</Button>
          </div>
          <p className="text-sm text-muted-foreground">{effectivePermissions(t.permissions,"{}").map(key=>permissionName(d,key)).join(", ")}</p>
        </article>)}
      </>}
      {tab==="invitations" && <>
        <select className={field} aria-label={d.invitations} value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">{d.all}</option>
          {["pending","accepted","declined","revoked","expired"].map(key=><option key={key} value={key}>{label(d,key)}</option>)}
        </select>
        {!matching.length && <p>{d.empty}</p>}
        {matching.map(inviteRow=><article key={inviteRow.id} className={card}>
          <div className={actions}><strong>{inviteRow.email}</strong> · {label(d,inviteRow.status)}</div>
          <p>{d.expires} {date(inviteRow.expiresAt)}</p>
          <Access d={d} data={data} rows={inviteRow.rows}/>
          <div className={actions}>
            <Button size="sm" variant="outline" onClick={()=>invite(inviteRow.email,inviteRow.rows)}>{d.resend}</Button>
            {inviteRow.status==="pending" && <Button size="sm" variant="outline" onClick={()=>review({action:"revoke",id:inviteRow.id})}>{d.revoke}</Button>}
          </div>
        </article>)}
      </>}
      {tab==="activity" && <div className={card}>
        <h2>{d.latest}</h2>
        <select aria-label={d.shops} value={filter} className={field} onChange={e=>setFilter(e.target.value)}>
          <option value="">{d.all}</option>
          {shops.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {!events.length && <p>{d.empty}</p>}
        {events.filter(e=>!filter || e.shopRecordId===filter).map(e=><article key={e.id} className="border-t pt-2">
          <p>{e.actor} · {label(d,e.action)} · {e.target} · {label(d,e.result)}</p>
          <p className="text-xs text-muted-foreground">{e.shopRecordId ? shopName(data,e.shopRecordId)+" · " : ""}{date(e.createdAt)}</p>
        </article>)}
      </div>}
    </>}
  </>;
}
