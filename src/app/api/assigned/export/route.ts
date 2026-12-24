import { requireAccountSession } from "@/lib/auth";
import { memberView } from "@/lib/team/access";
function csv(value:string){
  return '"'+(/^[=+@\-\t\r\n]/.test(value)?"'":"")+value.replaceAll('"','""')+'"';
}
export async function GET(request:Request){
  const session=await requireAccountSession();
  const view=await memberView(session,new URL(request.url).searchParams.get("shop")??"",true);
  if(!view)return new Response(null,{status:403});
  const amounts=view.access.keys.includes("sales.revenue");
  const rows=[["Order","Date","Status",...(amounts?["Currency","Total (cents)"]:[])],
    ...view.orders.map(o=>[o.id,o.createdAt.toISOString(),o.status,...(amounts?[o.currency,String(o.totalCents)]:[])])];
  return new Response(rows.map(r=>r.map(csv).join(",")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=orders.csv","Cache-Control":"private, no-store"}});
}
