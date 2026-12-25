import { z } from "zod";
import { requireAccountSession } from "@/lib/auth";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { listShopGroups } from "@/lib/shop-groups";
import { directoryPage,sharedDirectoryPage } from "@/lib/shop-directory";
import { assignedShops } from "@/lib/team/access";
import { ownerDirectory } from "@/lib/owner-directory";

const paging={term:z.string().max(100),page:z.number().int().min(0).max(100000)};
const schema=z.union([
  z.strictObject({...paging,group:z.string().min(1).max(128).nullable(),favorites:z.array(z.string().max(128)).max(1000)}),
  z.strictObject({...paging,mode:z.literal("shared")}),
  z.strictObject({...paging,mode:z.literal("owners"),owner:z.string().regex(/^[a-f0-9]{24}$/).nullable(),desc:z.boolean()}),
]);
function pageResponse(value:unknown) {
  return Response.json(value,{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(request:Request) {
  if(!request.headers.get("content-type")?.startsWith("application/json"))return new Response(null,{status:415});
  const session=await requireAccountSession();
  const params=schema.safeParse(await request.json().catch(()=>null));
  if(!params.success)return new Response(null,{status:400});
  if("mode" in params.data) {
    if(params.data.mode==="owners")return pageResponse(await ownerDirectory(session,params.data));
    return pageResponse(sharedDirectoryPage(await assignedShops(session),params.data));
  }
  const [registry,groups]=await Promise.all([listWorkspaceShops(session),listShopGroups(session.workspaceId)]);
  const active=registry.filter(s=>!s.archivedAt && (s.source==="managed" || (session.legacyAccess && s.source==="legacy")));
  return pageResponse(directoryPage(active,groups,params.data));
}
