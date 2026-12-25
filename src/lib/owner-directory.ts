import "server-only";
import {idsOf} from "./shop-groups";
import {cookies} from "next/headers";
import {platformPrisma} from "@/lib/db";
import {fullName,profileNames} from "./auth/profile";
import type {AuthSession} from "./auth/store";
import {assignedShops} from "./team/access";
import {ownerKey,RECENT_SHOPS,recentShops} from "./owner-recent";
import {pageSize,searchKey} from "./shop-directory";

type Filter={term:string;owner:string|null;desc:boolean;page:number};
type Owner={key:string;name:string;workspace:string;count:number};
export async function ownerDirectory(session:AuthSession,query:Filter){
  const [grants,store]=await Promise.all([assignedShops(session),cookies()]);
  const recent=recentShops(store.get(RECENT_SHOPS)?.value);
  const owners=new Map<string,Owner>();
  for(const {workspaceId,workspace} of grants){
    const existing=owners.get(workspaceId);
    if(existing)existing.count++;
    else owners.set(workspaceId,{key:ownerKey(session.accountId,workspaceId),workspace,name:workspace,count:1});
  }
  const ids=[...owners.keys()];
  for(let i=0;i<ids.length;i+=300){
    const memberships=await platformPrisma.authMembership.findMany({
      where:{role:"owner",suspendedAt:null,workspaceId:{in:ids.slice(i,i+300)}},
      select:{workspaceId:true,account:{select:{firstName:true,lastName:true,displayName:true}}},
      orderBy:{accountId:"asc"},
    });
    for(const {workspaceId,account} of memberships){
      const owner=owners.get(workspaceId)!;
      const label=fullName(profileNames(account));
      if(label && !label.includes("@"))owner.name=label;
    }
  }
  const compare=new Intl.Collator("en",{numeric:true,sensitivity:"base"}).compare;
  const ordered=[...owners.values()].sort((a,b)=>(query.desc?-1:1)*
    (compare(a.name,b.name)||compare(a.workspace,b.workspace)||a.key.localeCompare(b.key)));
  const rank=new Map(ordered.map(({key},index)=>[key,index]));
  const term=searchKey(query.term.trim());
  const tagged=new Set<string>();
  if(term)for(let i=0;i<ids.length;i+=300){
    const tags=await platformPrisma.shopGroup.findMany({where:{workspaceId:{in:ids.slice(i,i+300)}},
      select:{name:true,shopIds:true,workspaceId:true}});
    for(const tag of tags)if(searchKey(tag.name).includes(term)){
      for(const id of idsOf(tag.shopIds))tagged.add(JSON.stringify([tag.workspaceId,id]));
    }
  }
  const matches=grants.flatMap(({shopRecordId:id,name,roleName:role,workspaceId})=>{
    const owner=owners.get(workspaceId)!;
    if(query.owner && owner.key!==query.owner)return [];
    if(term && !tagged.has(JSON.stringify([workspaceId,id])) && ![owner.name,owner.workspace,name,role??""].some(value=>searchKey(value).includes(term)))return [];
    return [{id,name,role,ownerKey:owner.key,recent:recent.matches(owner.key,id)}];
  });
  matches.sort((a,b)=>rank.get(a.ownerKey)!-rank.get(b.ownerKey)! || Number(b.recent)-Number(a.recent) ||
    compare(a.name,b.name)||a.id.localeCompare(b.id));
  const offset=query.page*pageSize;
  return {owners:ordered,shops:matches.slice(offset,offset+pageSize),total:matches.length,more:matches.length>offset+pageSize};
}
export type OwnerPage=Awaited<ReturnType<typeof ownerDirectory>>;
