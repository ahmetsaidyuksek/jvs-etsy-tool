import { requireSharedSession } from "@/lib/team/selection";
import { memberView } from "@/lib/team/access";
function csv(value:string){
  return '"'+(/^[=+@\-\t\r\n]/.test(value)?"'":"")+value.replaceAll('"','""')+'"';
}
export async function GET(request:Request){
  const shop=new URL(request.url).searchParams.get("shop")??"";
  const session=await requireSharedSession(shop).catch(()=>null);
  if(!session)return new Response(null,{status:403});
  const view=await memberView(session,shop,true);
  if(!view)return new Response(null,{status:403});
  const amounts=view.access.keys.includes("sales.revenue");
  const rows=[["Order","Date","Status",...(amounts?["Currency","Total (cents)"]:[])],
    ...view.orders.map(o=>[o.id,o.createdAt.toISOString(),o.status,...(amounts?[o.currency,String(o.totalCents)]:[])])];
  return new Response(rows.map(r=>r.map(csv).join(",")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=orders.csv","Cache-Control":"private, no-store"}});
}
