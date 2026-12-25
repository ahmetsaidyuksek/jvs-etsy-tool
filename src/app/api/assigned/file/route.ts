import {requireSharedSession} from "@/lib/team/selection";
import {assignedDownload} from "@/lib/team/files";
import {requireAccountSession} from "@/lib/auth";
import {currentShopState,assertMutationScope} from "@/lib/etsy/shop-view";
import {taggedDownload} from "@/lib/tag-files";

async function resolveFile(query:URLSearchParams){
  const shop=query.get("shop")??"";
  if(query.get("action")==="tagged"){
    const session=await requireAccountSession();
    const {view}=await currentShopState(session);
    await assertMutationScope(session,view);
    if(!shop || view.selectedId!==shop || view.lostShared || shop==="all")throw Error("Unavailable");
    return taggedDownload(session,shop,query.get("record")??"",!!view.shared);
  }
  const session=await requireSharedSession(shop);
  return assignedDownload(session,shop,query.get("action"),query.get("record"));
}

export async function GET(request:Request) {
  const query=new URL(request.url).searchParams;
  const headers=new Headers({
    "Cache-Control":"private, no-store, max-age=0",
    "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy":"same-origin",
  });
  try{
    const {body,fileName}=await resolveFile(query);
    const name=fileName.replace(/[\u0000-\u001f\u007f/\\"]/g,"_").slice(0,180);
    headers.set("Content-Disposition","attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16)));
    headers.set("Content-Type","application/octet-stream");
    return new Response(new Uint8Array(body),{headers});
  }catch{
    return new Response(null,{status:404,headers});
  }
}
