"use client";

import Link from "next/link";
import {useState,useTransition} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import type {ActivityPage} from "@/lib/team/activity";
import {Activity} from "./activity";
import { Button } from "@/components/ui/button";
import {labels,label,permissionName} from "@/lib/team/labels";
import type { Dashboard } from "@/lib/team/dashboard";
import type { Operation } from "@/lib/team/management";
import {effectivePermissions} from "@/lib/team/permissions";
import {includeGroup,type Template} from "@/lib/team/scope";
import { Access,InvitationEditor,RoleEditor,RoleImpact,card,field,shopName,activeShops,isFixed,roleMembers,type Draft } from "./editors";
import { updateTeam } from "./actions";

const tabs = ["members","shops","roles","invitations","activity"] as const;
type Tab = typeof tabs[number];
type Role = Extract<Operation,{action:"role"}>;
const actions = "flex flex-wrap items-center gap-2";

export function Team({data,locale,activity}:{data:Dashboard;locale:keyof typeof labels;activity:ActivityPage|null}) {
  const d = labels[locale];
  const {templates,invites} = data;
  const shops=data.shops.filter(s=>!data.manage || s.id===data.manage);
  const members=data.manage ? data.members.map(member=>({
    ...member,rows:member.rows.filter(r=>r.shopRecordId===data.manage),
  })).filter(m=>m.rows.length>0) : data.members;
  const active=activeShops(data);
  const [roleShop,setRoleShop]=useState(data.manage ?? active[0]?.id ?? "");
  const selected=active.find(shop=>shop.id===roleShop) ?? active[0];
  const selectedId=selected?.id ?? "";
  const builtIns=templates.filter(isFixed);
  const customRoles=templates.filter(t=>!isFixed(t) && t.shopRecordId===selectedId);
  const online=data.manage?"/team/online?manage="+encodeURIComponent(data.manage):"/team/online";
  const self=(accountId:string)=>!!data.manage && accountId===data.self;
  const ownEmail=(email:string)=>email.trim().toLowerCase()===data.selfEmail.toLowerCase();
  const params=useSearchParams();
  const router=useRouter();
  const tab=tabs.find(key=>key===params.get("tab")) ?? "members";
  function setTab(next:Tab) {
    if(tab===next)return;
    const url=new URL(window.location.href);
    url.searchParams.set("tab",next);
    if(data.manage)url.searchParams.set("manage",data.manage);
    if(next==="activity" || tab==="activity")router.push(url.pathname+url.search,{scroll:false});
    else window.history.pushState(null,"",url.pathname+url.search);
  }
  const [status,setStatus] = useState("");
  const [draft,setDraft] = useState<Draft>();
  const [role,setRole] = useState<Role>();
  const [proposal,setProposal] = useState<Operation>();
  const [outcome,setOutcome] = useState("");
  const [pending,start] = useTransition();
  const date = (iso:string)=>new Date(iso).toLocaleString(locale,{timeZone:"UTC"})+" UTC";
  function review(value:Operation) {
    if(value.action==="assign")setDraft(prev=>prev && {...prev,rows:[value.row]});
    if(value.action==="invite")setDraft({email:value.email,rows:value.scope});
    if(value.action==="role")setRole(value);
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
    if(ownEmail(email))return;
    clear();
    const proposed=data.manage ? includeGroup(rows.filter(r=>r.shopRecordId===data.manage),[data.manage]) : rows;
    setDraft({email,rows:proposed});
    window.scrollTo(0,0);
  }
  function assign(member:Dashboard["members"][number],shopRecordId:string) {
    const row=member.rows.find(r=>r.shopRecordId===shopRecordId);
    const revision=member.revisions[shopRecordId];
    if(self(member.id) || !row || !revision || member.suspended || !active.some(s=>s.id===shopRecordId))return;
    clear();
    setDraft({email:member.email,accountId:member.id,rows:[row],revision});
    window.scrollTo(0,0);
  }
  function edit(template?:Template,copy=false) {
    clear();
    setRole({action:"role",shopRecordId:copy ? selectedId : template?.shopRecordId || selectedId,id:copy ? null : template?.id ?? null,version:copy ? null : template?.updatedAt ?? null,
      name:template ? (template.name+(copy ? " · "+d.copy : "")).slice(0,60) : "",
      keys:effectivePermissions(template?.permissions ?? "[]","{}"),impact:[],
    });
    window.scrollTo(0,0);
  }
  function submit(form:FormData) {
    if(!proposal || pending) return;
    start(async()=>{
      const result = await updateTeam(proposal,String(form.get("code")),data.manage).catch(()=>"error");
      if(result==="sent" || result==="ok") {
        clear();
        if(proposal.action==="invite") {setTab("invitations");setStatus("")}
        if(proposal.action==="role")setRoleShop(proposal.shopRecordId);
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
      <p className="text-muted-foreground">{data.manage ? d.delegatedInvite : d.newest} {d.retry}</p>
    </>}
    {proposal.action==="role" && <RoleImpact d={d} data={data} role={proposal}/>}
    {proposal.action==="deleteRole" && <>
      <h3 className="font-semibold">{templates.find(t=>t.id===proposal.id)?.name} · {shopName(data,proposal.shopRecordId)}</h3>
      <p>{d.deleteRoleHint} {d.removeTemplate}</p>
    </>}
    {proposal.action==="revoke" && <p>{invites.find(i=>i.id===proposal.id)?.email}</p>}
    {"accountId" in proposal && <p>{members.find(m=>m.id===proposal.accountId)?.email}</p>}
    {proposal.action==="assign" && <>
      <p className="text-muted-foreground">{d.immediate}</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={card}><h3 className="font-semibold">{d.beforeChange}</h3>
          <Access d={d} data={data} rows={members.find(m=>m.id===proposal.accountId)?.rows.filter(row=>row.shopRecordId===proposal.row.shopRecordId) ?? []}/>
        </div>
        <div className={card}><h3 className="font-semibold">{d.afterChange}</h3>
          <Access d={d} data={data} rows={[proposal.row]} preview/>
        </div>
      </div>
    </>}
    {proposal.action==="remove" && <p>{shopName(data,proposal.shopRecordId)}</p>}
    <label className="grid gap-1 max-w-xs">{d.code}
      <input name="code" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className={field}/>
    </label>
    {message}
    <div className={actions}>
      <Button type="submit" disabled={pending}>{proposal.action==="invite" ? d.send : d.confirm}</Button>
      {(draft || role) && <Button type="button" disabled={pending} variant="outline" onClick={()=>{setProposal(undefined);setOutcome("")}}>{d.edit}</Button>}
      <Button type="button" disabled={pending} variant="ghost" onClick={clear}>{d.cancel}</Button>
    </div>
  </form>;

  const props = {d,data,review,cancel:clear};
  const matching = invites.filter(i=>(!status || i.status===status) && (!data.manage || i.rows.every(row=>row.shopRecordId===data.manage)));
  function memberActions(member:Dashboard["members"][number],shopRecordId:string) {
    if(self(member.id))return <span className="text-muted-foreground">{d.self}</span>;
    return <div className={actions}>
      {!member.suspended && active.some(s=>s.id===shopRecordId) &&
        <Button size="sm" variant="outline" onClick={()=>assign(member,shopRecordId)}>{d.changeRole}</Button>}
      <Button size="sm" variant="ghost" className="text-destructive" onClick={()=>review({action:"remove",accountId:member.id,shopRecordId})}>{d.remove}</Button>
    </div>;
  }
  return <>
    {data.manage && <p className="rounded-lg border bg-muted/40 px-4 py-3 font-medium">{d.atShop} · {shopName(data,data.manage)}</p>}
    <div className="flex items-center justify-between flex-wrap gap-2">
      <nav className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {tabs.map(key=><Button key={key} size="sm" aria-pressed={tab===key} variant={tab===key ? "outline" : "ghost"} onClick={()=>{clear();setTab(key)}}>{d[key]}</Button>)}
      </nav>
      <div className={actions}>
        <Link className="px-2 underline underline-offset-4" href={online}>{d.onlineTeam}</Link>
        <Button disabled={!active.length} onClick={()=>invite()}>{d.invite}</Button>
      </div>
    </div>
    {message}
    {draft ? <InvitationEditor {...props} draft={draft}/> : role ? <RoleEditor {...props} initial={role}/> : <>
      {tab==="members" && <>
        {!members.length && <p className={card}>{d.empty}</p>}
        {members.map(m=><article key={m.id} className={card}>
          <div className={actions}>
            <h2 className="mr-auto font-semibold break-all">{m.email} {m.suspended && " · "+d.suspended}</h2>
            {self(m.id) && <span className="text-xs text-muted-foreground">{d.selfLock}</span>}
            {!data.manage && <>
              {!m.suspended && active.some(s=>!m.rows.some(row=>row.shopRecordId===s.id)) &&
                <Button size="sm" onClick={()=>invite(m.email)}>{d.inviteNew}</Button>}
              <Button size="sm" variant="outline" onClick={()=>review({action:m.suspended ? "resume" : "suspend",accountId:m.id})}>{m.suspended ? d.resume : d.suspend}</Button>
              <Button size="sm" variant="ghost" onClick={()=>review({action:"disconnect",accountId:m.id})}>{d.disconnect}</Button>
            </>}
          </div>
          {m.rows.map(row=><div key={row.shopRecordId} className="flex items-start justify-between gap-3 flex-wrap border-t pt-3">
            <div className="flex-1 min-w-56"><Access d={d} data={data} rows={[row]}/></div>
            {memberActions(m,row.shopRecordId)}
          </div>)}
        </article>)}
      </>}
      {tab==="shops" && <>
        {!shops.length && <p className={card}>{d.noShops}</p>}
        {shops.map(shop=><article key={shop.id} className={card}>
          <div className={actions}>
            <h2 className="mr-auto font-semibold">{shop.name} {shop.archived && d.inactive}</h2>
            {!shop.archived && <><Button size="sm" variant="outline" onClick={()=>{setRoleShop(shop.id);setTab("roles")}}>{d.shopRoles}</Button>
              <Button size="sm" variant="outline" onClick={()=>invite("",includeGroup([],[shop.id]))}>{d.invite}</Button></>}
          </div>
          {members.filter(m=>m.rows.some(row=>row.shopRecordId===shop.id)).map(member=><div key={member.id} className="grid gap-2 border-t pt-3">
            <div className={actions}>
              <strong>{member.email} {member.suspended && d.suspended}</strong>
              {memberActions(member,shop.id)}
            </div>
            <Access d={d} data={data} rows={member.rows.filter(row=>row.shopRecordId===shop.id)}/>
          </div>)}
        </article>)}
      </>}
      {tab==="roles" && <>
        <section className={card}>
          <div className={actions}>
            <label className="grid gap-1 font-medium sm:min-w-60">{d.roleShop}
              <select value={selectedId} disabled={!!data.manage || !active.length} className={field} onChange={e=>setRoleShop(e.target.value)}>
                {!active.length && <option value="">{d.pickShop}</option>}
                {active.map(shop=><option key={shop.id} value={shop.id}>{shop.name}</option>)}
              </select>
            </label>
            <Button className="self-end" disabled={!selected} onClick={()=>edit()}>{d.newRole}</Button>
          </div>
          <p className="text-muted-foreground">{d.shopHint}</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-base font-semibold">{d.shopRoles}{selected && " · "+selected.name}</h2>
          {!customRoles.length && <p className={card}>{selected ? d.noRoles : d.noShops}</p>}
          {customRoles.map(t=>{
            const users=roleMembers(data,t.id,selectedId);
            const affectsSelf=users.some(m=>self(m.id));
            return <article key={t.id} className={card}>
              <div className={actions}>
                <h3 className="mr-auto font-semibold break-words">{t.name}</h3>
                {!affectsSelf && <Button variant="outline" size="sm" onClick={()=>edit(t)}>{d.edit}</Button>}
                <Button variant="outline" size="sm" onClick={()=>edit(t,true)}>{d.copy}</Button>
                <Button variant="ghost" size="sm" className="text-destructive" disabled={!!users.length}
                  onClick={()=>review({action:"deleteRole",id:t.id,shopRecordId:selectedId,version:t.updatedAt})}>{d.deleteRole}</Button>
              </div>
              <p className="text-xs text-muted-foreground">{d.roleUsed} · {users.length}</p>
              {!!users.length && <details><summary className="cursor-pointer">{d.roleInUse}</summary>
                {users.map(m=><p key={m.id}>{m.email}</p>)}</details>}
              <p>{effectivePermissions(t.permissions,"{}").map(key=>permissionName(d,key)).join(", ")}</p>
            </article>;
          })}
        </section>
        <section className="space-y-3">
          <h2 className="text-base font-semibold">{d.fixedRoles}</h2>
          <p className="text-sm text-muted-foreground">{d.fixedHint}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {builtIns.map(t=>{
              const keys=effectivePermissions(t.permissions,"{}");
              return <article key={t.id} className={card}>
                <div className={actions}>
                  <h3 className="mr-auto font-semibold">{t.name}</h3>
                  {t.id!=="fixed:admin" && <Button disabled={!selected} variant="outline" size="sm" onClick={()=>edit(t,true)}>{d.copy}</Button>}
                </div>
                {t.id==="fixed:admin" && <p>{d.adminHint}</p>}
                <details>
                  <summary className="cursor-pointer text-muted-foreground">{d.allowed} · {keys.length}</summary>
                  <ul className="mt-2 grid grid-cols-1 gap-1 text-xs">{keys.map(k=><li key={k}>{permissionName(d,k)}</li>)}</ul>
                </details>
              </article>;
            })}
          </div>
        </section>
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
          {!ownEmail(inviteRow.email) && <div className={actions}>
            <Button size="sm" variant="outline" onClick={()=>invite(inviteRow.email,inviteRow.rows)}>{d.resend}</Button>
            {inviteRow.status==="pending" && <Button size="sm" variant="outline" onClick={()=>review({action:"revoke",id:inviteRow.id})}>{d.revoke}</Button>}
          </div>}
        </article>)}
      </>}
      {tab==="activity" && (activity ? <Activity locale={locale} page={activity} shops={shops} manage={data.manage}/> : <p>{d.loading}</p>)}
    </>}
  </>;
}
