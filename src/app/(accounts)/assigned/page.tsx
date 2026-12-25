import {Suspense} from "react";
import {redirect} from "next/navigation";
import {requireAccountSession} from "@/lib/auth";
import {currentShopState} from "@/lib/etsy/shop-view";
import {getLocale} from "@/lib/i18n/server";
import {sharedWork} from "@/lib/i18n/dictionaries/shared-work";
import {assignments} from "@/lib/team/access";
import {platformPrisma as db} from "@/lib/db";
import {SelectShopButton} from "../shops/select-shop-button";

type Props={searchParams:Promise<Record<string,string|string[]|undefined>>};
// Old bookmarks must not switch a user's active shop on a GET request.
async function Legacy({searchParams}:Props){
  const {shop,report}=await searchParams;
  const session=await requireAccountSession();
  const {view}=await currentShopState(session);
  if(typeof shop==="string" && shop && shop.length<=160 && shop!==view.shared?.shopRecordId){
    const [target]=await assignments(db,session,shop);
    if(target)return <SelectShopButton id={"shared:"+shop} label={sharedWork[await getLocale()].open+" · "+target.name} icon="open"/>;
  }
  if(view.shared && report===view.shared.workspaceId)redirect("/?report="+encodeURIComponent(report));
  redirect(view.shared?"/":"/workspace");
}
export default function Page(props:Props){return <Suspense><Legacy {...props}/></Suspense>}
