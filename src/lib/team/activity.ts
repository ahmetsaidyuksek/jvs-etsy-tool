import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { AuthSession } from "@/lib/auth/store";
import { platformPrisma as db } from "@/lib/db";
import { resolveTeam } from "./authority";
import { labels } from "./labels";

export type TeamSearch = Record<string, string | string[] | undefined>;
export const eventPageSize = 25;
const date = z.union([z.literal(""), z.iso.date()]).default("");
const value = z.string().max(160).default("");
const filters = z.object({
  actor:value, action:value, shop:value, result:value,
  from:date, to:date,
  page:z.string().regex(/^[1-9]\d{0,7}$/).default("1"),
}).refine(f=>!f.from || !f.to || f.from<=f.to);

export async function activityPage(session:AuthSession,locale:keyof typeof labels,query:TeamSearch,manage:string|null=null){
  if(session.role!=="owner" || !session.emailVerified || !session.mfaVerifiedAt)throw Error("Owner verification required");

  return db.$transaction(async tx=>{
    const {workspaceId}=await resolveTeam(tx,session,manage);
    const shopRecordId=manage??undefined;
    // Build all facets within the active workspace. Former and unrelated accounts
    // share one anonymous label, including in filters and serialized props.
    const actors=await tx.authAccount.findMany({
      where:{memberships:{some:{workspaceId,assignments:manage?{some:{shopRecordId}}:undefined}}},
      select:{id:true,email:true},orderBy:{email:"asc"},
    });
    const actions=await tx.teamEvent.groupBy({
      by:["action"],where:{workspaceId,shopRecordId},orderBy:{action:"asc"},
    });
    const results=await tx.teamEvent.groupBy({
      by:["result"],where:{workspaceId,shopRecordId},orderBy:{result:"asc"},
    });
    const shops=await tx.authWorkspaceShop.findMany({
      where:{workspaceId,id:shopRecordId},select:{id:true},
    });
    const options={
      actors,actions:actions.map(a=>a.action),results:results.map(r=>r.result),
    };
    const parsed=filters.safeParse(query);
    const f=parsed.data;
    if(!f || (manage && f.shop && f.shop!==manage) || (f.actor && f.actor!=="~other" && !actors.some(a=>a.id===f.actor)) ||
       (f.shop && f.shop!=="~none" && !shops.some(s=>s.id===f.shop)) ||
       (f.action && !options.actions.includes(f.action)) ||
       (f.result && !options.results.includes(f.result))) {
      return {invalid:true as const,...options};
    }
    const where:Prisma.TeamEventWhereInput={
      workspaceId,
      actorId:f.actor==="~other" ? {notIn:actors.map(a=>a.id)} : f.actor || undefined,
      shopRecordId:manage ?? (f.shop==="~none" ? null : f.shop || undefined),
      action:f.action || undefined,
      result:f.result || undefined,
      createdAt:{
        gte:f.from ? new Date(f.from+"T00:00:00.000Z") : undefined,
        lte:f.to ? new Date(f.to+"T23:59:59.999Z") : undefined,
      },
    };
    const total=await tx.teamEvent.count({where});
    const pages=Math.max(1,Math.ceil(total/eventPageSize));
    const page=Math.min(Number(f.page),pages);
    const skip=(page-1)*eventPageSize;
    const events=await tx.teamEvent.findMany({
      where,orderBy:[{createdAt:"desc"},{id:"desc"}],skip,take:eventPageSize,
      select:{id:true,action:true,result:true,target:true,shopRecordId:true,createdAt:true,actorId:true},
    });
    const emails=new Map(actors.map(a=>[a.id,a.email]));
    return {
      invalid:false as const,...options,filters:f,page,pages,total,skip,
      events:events.map(({actorId,createdAt,...event})=>({
        ...event,createdAt:createdAt.toISOString(),actor:emails.get(actorId) ?? labels[locale].agent,
      })),
    };
  });
}
export type ActivityPage=Awaited<ReturnType<typeof activityPage>>;
