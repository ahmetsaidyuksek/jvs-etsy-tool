import {getSession} from "@/lib/auth";
import {recordPresence} from "@/lib/team/presence";

export async function POST(request:Request){
  const session=await getSession();
  if(!session)return new Response(null,{status:401});
  // Custom header requires a same-origin request without permitting cross-origin preflights.
  if(request.headers.get("x-jvs-presence")!=="1" || request.headers.get("sec-fetch-site")==="cross-site")
    return new Response(null,{status:403});
  const shop=new URL(request.url).searchParams.get("shop");
  if(shop!==null && (!shop || shop.length>160))return new Response(null,{status:400});
  const ok=await recordPresence(session,shop);
  return new Response(null,{status:ok?204:403});
}
