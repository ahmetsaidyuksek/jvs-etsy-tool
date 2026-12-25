"use client";

import {ChevronRight,Plus,Search,UserPlus,Users} from "lucide-react";
import {teamUI} from "@/lib/i18n/dictionaries/team-ui";
import {teamHref,type TeamView} from "./navigation";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import type {ActivityPage} from "@/lib/team/activity";
import {Activity} from "./activity";
import { Button } from "@/components/ui/button";
import {labels,label} from "@/lib/team/labels";
import type { Dashboard } from "@/lib/team/dashboard";
import type { Operation } from "@/lib/team/management";
import {effectivePermissions} from "@/lib/team/permissions";
import {includeGroup,type Template} from "@/lib/team/scope";
import { Access,PermissionSummary,InvitationEditor,RoleEditor,RoleImpact,card,field,shopName,activeShops,isFixed,roleMembers,type Draft } from "./editors";
import { updateTeam } from "./actions";

type Role = Extract<Operation,{action:"role"}>;
const actions = "flex flex-wrap items-center gap-2";

export function Team({data,locale,activity,tab,initialShop}:{initialShop?:string;tab:Exclude<TeamView,"online">;data:Dashboard;locale:keyof typeof labels;activity:ActivityPage|null}) {
  const d = labels[locale],t=teamUI[locale];
  const [shop,setShop]=useState(data.manage ?? "");
  const [search,setSearch]=useState("");
  const {templates,invites} = data;
  const shops=data.shops.filter(s=>!data.manage || s.id===data.manage);
  const members=data.manage ? data.members.map(member=>({
    ...member,rows:member.rows.filter(r=>r.shopRecordId===data.manage),
  })).filter(m=>m.rows.length>0) : data.members;
  const active=activeShops(data);
  const [roleShop,setRoleShop]=useState(data.manage ?? initialShop ?? active[0]?.id ?? "");
  const selected=active.find(shop=>shop.id===roleShop) ?? active[0];
  const selectedId=selected?.id ?? "";
  const builtIns=templates.filter(isFixed);
  const customRoles=templates.filter(t=>!isFixed(t) && t.shopRecordId===selectedId);
  const self=(accountId:string)=>!!data.manage && accountId===data.self;
  const ownEmail=(email:string)=>email.trim().toLowerCase()===data.selfEmail.toLowerCase();
  const router=useRouter();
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
        if(proposal.action==="invite"){
          setStatus("");
          if(tab!=="invitations")router.push(teamHref("invitations",data.manage));
        }
        if(proposal.action==="role")setRoleShop(proposal.shopRecordId);
      }
      setOutcome(result);
    });
  }
  const message=outcome && <p role="status" className={["ok","sent"].includes(outcome) ? "text-emerald-700" : "text-destructive"}>{label(d,outcome)}</p>;
  if(proposal) return <form className={card+" mx-auto max-w-3xl"} action={submit}>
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
          <Access d={d} data={data} rows={members.find(m=>m.id===proposal.accountId)?.rows.filter(row=>row.shopRecordId===proposal.row.shopRecordId) ?? []} preview/>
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
    <p className="text-xs text-muted-foreground">{t.otpHint}</p>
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
  const filtered=members.filter(m=>m.email.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!shop || m.rows.some(row=>row.shopRecordId===shop)));
  const onShop=shops.find(s=>s.id===shop);
  function head(title:string,count:number) {
    return <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        {title}<span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{count}</span>
      </h2>
      <Button disabled={!active.length} onClick={()=>invite("",shop && !onShop?.archived ? includeGroup([],[shop]) : [])}>
        <UserPlus/>{d.invite}
      </Button>
    </div>;
  }
  return <>
    {message}
    {draft ? <InvitationEditor {...props} draft={draft}/> : role ? <RoleEditor {...props} initial={role}/> : <>
      {tab==="members" && <section className="space-y-4">
        {head(t.membersTitle,filtered.length)}
        <div className={actions}>
          <label className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden/>
            <input className={field+" h-10 w-full pl-9"} aria-label={t.memberSearch} type="search" maxLength={254}
              placeholder={t.memberSearch} value={search} onChange={e=>setSearch(e.target.value)}/>
          </label>
          {!data.manage && <select aria-label={t.filterByShop} className={field+" h-10 max-w-full"} value={shop} onChange={e=>setShop(e.target.value)}>
            <option value="">{t.allShops}</option>
            {shops.map(s=><option key={s.id} value={s.id}>{s.name}{s.archived && " · "+d.inactive}</option>)}
          </select>}
          {onShop && !onShop.archived && <Button variant="outline" onClick={()=>router.push(teamHref("roles",data.manage)+"&shop="+encodeURIComponent(onShop.id))}>{d.shopRoles}</Button>}
        </div>
        {!filtered.length && <div className="grid justify-items-center gap-3 rounded-xl border border-dashed px-5 py-12 text-center text-muted-foreground">
          <Users className="size-6"/>{!members.length ? (active.length ? t.inviteFirst : d.noShops) : t.noMatch}
        </div>}
        {!!filtered.length && <div className="divide-y rounded-xl border bg-card">
          {filtered.map(m=><article key={m.id} className="grid min-w-0 items-start gap-3 p-4 sm:px-5 lg:grid-cols-[minmax(11rem,1fr)_2fr]">
            <div className="flex min-w-0 flex-wrap items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold uppercase text-primary" aria-hidden>{m.email.charAt(0)}</span>
              <div className="min-w-0 flex-1 space-y-1 pt-1">
                <h3 className="font-semibold break-all">{m.email}</h3>
                {m.suspended && <p className="text-xs text-destructive">{d.suspended}</p>}
                {self(m.id) && <p className="text-xs text-muted-foreground">{d.selfLock}</p>}
                {!data.manage && <details>
                  <summary className="w-fit cursor-pointer text-xs text-muted-foreground hover:text-foreground">{t.moreActions}</summary>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {!m.suspended && active.some(s=>!m.rows.some(row=>row.shopRecordId===s.id)) &&
                      <Button size="sm" variant="outline" onClick={()=>invite(m.email)}>{d.inviteNew}</Button>}
                    <Button size="sm" variant="outline" onClick={()=>review({action:m.suspended ? "resume" : "suspend",accountId:m.id})}>{m.suspended ? d.resume : d.suspend}</Button>
                    <Button size="sm" variant="destructive" onClick={()=>review({action:"disconnect",accountId:m.id})}>{d.disconnect}</Button>
                  </div>
                </details>}
              </div>
            </div>
            <div className="divide-y">
              {!m.rows.length && <p className="pt-1 text-muted-foreground">{t.noAccess}</p>}
              {m.rows.filter(row=>!shop || row.shopRecordId===shop).map(row=>
                <div key={row.shopRecordId} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <Access d={d} data={data} rows={[row]}/>
                  {memberActions(m,row.shopRecordId)}
                </div>)}
            </div>
          </article>)}
        </div>}
      </section>}
      {tab==="invitations" && <section className="space-y-4">
        {head(d.invitations,matching.length)}
        <select className={field} aria-label={t.status} value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">{d.all}</option>
          {["pending","accepted","declined","revoked","expired"].map(key=><option key={key} value={key}>{label(d,key)}</option>)}
        </select>
        {!matching.length && <p className="rounded-xl border border-dashed px-5 py-12 text-center text-muted-foreground">{t.inviteEmpty}</p>}
        {!!matching.length && <div className="divide-y rounded-xl border bg-card">
          {matching.map(i=><article key={i.id} className="grid items-start gap-3 p-4 sm:px-5 lg:grid-cols-[minmax(14rem,1fr)_1fr_auto]">
            <div className="space-y-1">
              <h3 className="break-all font-semibold">{i.email}</h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-muted px-2 py-1 text-xs">{label(d,i.status)}</span>
                {i.status==="pending" && <p className="text-xs text-muted-foreground">{d.expires} {date(i.expiresAt)}</p>}
              </div>
            </div>
            <div className="space-y-2"><Access d={d} data={data} rows={i.rows}/></div>
            {!ownEmail(i.email) && <div className={actions}>
              <Button size="sm" variant="outline" onClick={()=>invite(i.email,i.rows)}>{d.resend}</Button>
              {i.status==="pending" && <Button size="sm" variant="ghost" className="text-destructive" onClick={()=>review({action:"revoke",id:i.id})}>{d.revoke}</Button>}
            </div>}
          </article>)}
        </div>}
      </section>}
      {tab==="roles" && <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="grid min-w-0 max-w-full gap-1.5 font-medium sm:min-w-64">{d.roleShop}
            <select value={selectedId} disabled={!!data.manage || !active.length} className={field} onChange={e=>setRoleShop(e.target.value)}>
              {!active.length && <option value="">{d.pickShop}</option>}
              {active.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <Button disabled={!selected} onClick={()=>edit()}><Plus/>{d.newRole}</Button>
        </div>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{d.fixedRoles}</h2>
          <p className="text-sm text-muted-foreground">{d.fixedHint}</p>
          <div className="divide-y rounded-xl border bg-card">
            {builtIns.map(tpl=>{
              const keys=effectivePermissions(tpl.permissions,"{}");
              const description={
                "fixed:admin":t.roleSummaryAdmin, "fixed:listing":t.roleSummaryListing,
                "fixed:designer":t.roleSummaryDesigner, "fixed:sales":t.roleSummarySales,
                "fixed:finance":t.roleSummaryFinance,
              };
              return <details key={tpl.id} className="group p-4 sm:px-5">
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground group-open:rotate-90"/>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-medium">{tpl.name}</h3>
                    <p className="text-xs text-muted-foreground">{description[tpl.id as keyof typeof description]}</p>
                  </div>
                  <span className="rounded-md bg-muted px-2 py-1 text-xs">{t.rights} · {keys.length}</span>
                </summary>
                <div className="mt-3 space-y-3 border-t pt-3">
                  {tpl.id==="fixed:admin" ? <p>{d.adminHint}</p> : <Button disabled={!selected} variant="outline" size="sm" onClick={()=>edit(tpl,true)}>{d.copy}</Button>}
                  <PermissionSummary d={d} keys={keys}/>
                </div>
              </details>;
            })}
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{d.shopRoles}{selected && " · "+selected.name}</h2>
          <p className="text-muted-foreground">{d.shopHint}</p>
          {!customRoles.length && <p className={card}>{selected ? d.noRoles : d.noShops}</p>}
          {customRoles.map(tpl=>{
            const users=roleMembers(data,tpl.id,selectedId);
            const affectsSelf=users.some(m=>self(m.id));
            const keys=effectivePermissions(tpl.permissions,"{}");
            return <article key={tpl.id} className={card}>
              <div className={actions}>
                <h3 className="mr-auto font-semibold break-words">{tpl.name}</h3>
                {!affectsSelf && <Button variant="outline" size="sm" onClick={()=>edit(tpl)}>{d.edit}</Button>}
                <Button variant="outline" size="sm" onClick={()=>edit(tpl,true)}>{d.copy}</Button>
                <Button variant="ghost" size="sm" className="text-destructive" disabled={!!users.length}
                  onClick={()=>review({action:"deleteRole",id:tpl.id,shopRecordId:selectedId,version:tpl.updatedAt})}>{d.deleteRole}</Button>
              </div>
              <details>
                <summary className="cursor-pointer">{t.rights} · {keys.length}</summary>
                <PermissionSummary d={d} keys={keys}/>
              </details>
              {!!users.length && <details>
                <summary className="cursor-pointer">{d.roleUsed} · {users.length}</summary>
                <p className="py-2 text-muted-foreground">{d.roleInUse}</p>
                {users.map(m=><p key={m.id} className="break-all">{m.email}</p>)}
              </details>}
            </article>;
          })}
        </section>
      </>}
      {tab==="activity" && (activity ? <Activity locale={locale} page={activity} shops={shops} manage={data.manage}/> : <p>{d.loading}</p>)}
    </>}
  </>;
}
