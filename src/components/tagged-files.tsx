import { Download, Tags } from "lucide-react";
import {requireAccountSession} from "@/lib/auth";
import {currentShopState} from "@/lib/etsy/shop-view";
import {taggedFiles} from "@/lib/tag-files";
import {getLocale} from "@/lib/i18n/server";
import {tagLabels} from "@/lib/i18n/dictionaries/tags";

export async function TaggedFiles(){
  const session=await requireAccountSession();
  const {view}=await currentShopState(session);
  const id=view.selectedId,keys=view.shared?.keys;
  if(!id || id==="all" || view.lostShared || (keys && (!keys.includes("resources.use")||!keys.includes("designs.view"))))return null;
  const files=await taggedFiles(session,id,!!view.shared);
  if(!files.length)return null;
  const d=tagLabels[await getLocale()];
  return <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
    <h2 className="flex items-center gap-2 font-semibold"><Tags className="size-4 text-primary"/>{d.shared} ({files.length})</h2>
    <div className="max-h-64 divide-y overflow-auto">{files.map(f=><div key={f.id} className="flex items-center justify-between gap-2 py-2">
      <span className="truncate" title={f.fileName}>{f.fileName}</span>
      {(!keys||keys.includes("designs.download"))&&<a className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline" download
        href={"/api/assigned/file?"+new URLSearchParams({shop:id,action:"tagged",record:f.id})}><Download className="size-4"/>{d.download}</a>}
    </div>)}</div>
  </section>;
}
