import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {requireOwnerWorkspaceSession} from "@/lib/auth";
import type {AuthSession} from "@/lib/auth/store";
import {getLocale} from "@/lib/i18n/server";
import {assignedFiles} from "@/lib/i18n/dictionaries/assigned-files";
import type {Permission} from "@/lib/team/permissions";
import {filePanel,mutateAssignedFile} from "@/lib/team/files";

async function submit(form:FormData){
  "use server";
  const session=await requireOwnerWorkspaceSession();
  const shop=String(form.get("shop")??"");
  const result=await mutateAssignedFile(session,shop,form).then(()=>"saved",()=>"blocked");
  revalidatePath("/assigned");
  redirect("/assigned?shop="+encodeURIComponent(shop)+"&result="+result);
}

const card="rounded-xl border bg-card p-5 space-y-3";
const row="flex flex-wrap items-center gap-2";
const field="rounded-lg border bg-background px-3 py-2 min-w-0";
const primary="rounded-lg px-3 py-2 bg-primary text-primary-foreground";

export async function Files({session,id,keys}:{session:AuthSession;id:string;keys:Permission[]}){
  const has=(key:Permission)=>keys.includes(key);
  if(!keys.some(k=>["designs.upload","designs.download","designs.delete","mockups.download","mockups.edit","trash.restore"].includes(k)))return null;
  const d=assignedFiles[await getLocale()];
  const data=await filePanel(session,id,keys).catch(()=>null);
  if(!data)return null;
  function target(action:Permission,record:string){
    return <>
      <input type="hidden" name="shop" value={id}/>
      <input type="hidden" name="action" value={action}/>
      <input type="hidden" name="record" value={record}/>
    </>;
  }
  function link(action:Permission,record:string,name:string){
    const query=new URLSearchParams({shop:id,action,record});
    return <a download className="break-all text-primary underline underline-offset-4" href={"/api/assigned/file?"+query.toString()}>{d.download} · {name}</a>;
  }
  function uploader(record:string,newSku=false){
    if(!has("designs.upload"))return null;
    return <form action={submit}>
      {target("designs.upload",record)}
      {newSku && <input type="hidden" name="new" value="1"/>}
      <input className={field} type="file" name="file" aria-label={d.upload} required accept="image/png,image/jpeg,image/webp"/>
      <button type="submit" className={primary}>{newSku ? d.newSku+" · " : ""}{d.upload}</button>
    </form>;
  }
  return <>
    {has("designs.view") && <section className={card}>
      <h2>{d.designs}</h2>
      {has("designs.upload")&&<p className="text-muted-foreground">{d.uploadHint}</p>}
      {has("designs.delete")&&<p className="text-muted-foreground">{d.removeHint}</p>}
      {!data.designs.length && <p>{d.empty}</p>}
      {data.designs.map(section=><details key={section.id} className="border-t py-2 space-y-3">
        <summary className="cursor-pointer font-semibold">{section.name}</summary>
        {section.homeShopId===id && uploader(section.id,true)}
        {section.skus.map(sku=><article key={sku.id} className="space-y-2 rounded-lg border p-3">
          <strong>{sku.code}</strong>
          {section.homeShopId===id && uploader(sku.id)}
          {sku.designs.map((design,index)=><div key={design.id} className={row}>
            <span className="font-medium">#{design.number}</span>
            {design.files.map(f=><span key={f.id}>{has("designs.download")?link("designs.download",f.id,f.fileName):f.fileName}</span>)}
            {section.homeShopId===id && index===sku.designs.length-1 && has("designs.delete") &&
              <form action={submit}>{target("designs.delete",design.id)}<button type="submit" className={field+" text-destructive"}>{d.remove}</button></form>}
          </div>)}
        </article>)}
      </details>)}
    </section>}
    {has("mockups.view") && <section className={card}>
      <h2>{d.mockups}</h2>
      {has("mockups.edit") && <p className="text-muted-foreground">{d.privateOnly}</p>}
      {!data.mockups.length && <p>{d.empty}</p>}
      {data.mockups.map(m=><article key={m.id} className="space-y-2 border-t pt-3">
        {has("mockups.download")?link("mockups.download",m.id,m.fileName):m.fileName}
        {has("mockups.edit") && m.homeShopId===id && <form action={submit}>
          {target("mockups.edit",m.id)}
          <label>{d.label}<input required className={field+" block"} name="label" defaultValue={m.viewLabel} maxLength={60}/></label>
          <label>{d.note}<input className={field+" block"} name="note" defaultValue={m.viewNote} maxLength={500}/></label>
          <button type="submit" className={primary}>{d.save}</button>
        </form>}
      </article>)}
    </section>}
    {has("trash.restore")&&<section className={card}>
      <h2>{d.trash}</h2>
      {!data.trash.length && <p>{d.empty}</p>}
      {data.trash.map(entry=><form key={entry.id} action={submit} className={row}>
        {target("trash.restore",entry.id)}
        <strong>{entry.label}</strong>
        <span>{d.ends} {entry.expiresAt.toISOString().slice(0,10)} UTC</span>
        <button className={field} type="submit">{d.restore}</button>
      </form>)}
    </section>}
  </>;
}
