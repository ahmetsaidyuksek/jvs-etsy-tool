import { z } from "zod";
import { requireAccountSession } from "@/lib/auth";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { listShopGroups } from "@/lib/shop-groups";
import { directoryPage } from "@/lib/shop-directory";

const schema=z.strictObject({
  term:z.string().max(100),group:z.string().min(1).max(128).nullable(),
  page:z.number().int().min(0).max(100000),favorites:z.array(z.string().max(128)).max(1000),
});
export async function POST(request:Request) {
  if(!request.headers.get("content-type")?.startsWith("application/json"))return new Response(null,{status:415});
  const session=await requireAccountSession();
  const params=schema.safeParse(await request.json().catch(()=>null));
  if(!params.success)return new Response(null,{status:400});
  const [registry,groups]=await Promise.all([listWorkspaceShops(session),listShopGroups(session.workspaceId)]);
  const active=registry.filter(s=>!s.archivedAt && (s.source==="managed" || (session.legacyAccess && s.source==="legacy")));
  return Response.json(directoryPage(active,groups,params.data),{headers:{"Cache-Control":"private, no-store"}});
}
