import { Download, FolderOpen, ImageIcon, RotateCcw, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { sharedLibrary } from "@/lib/i18n/dictionaries/shared-library";
import { changeAssigned } from "@/lib/team/access";
import { readAssigned } from "@/lib/team/delegate";
import { prisma } from "@/lib/db";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {requireSharedSession} from "@/lib/team/selection";
import type {AuthSession} from "@/lib/auth/store";
import {getLocale} from "@/lib/i18n/server";
import {assignedFiles} from "@/lib/i18n/dictionaries/assigned-files";
import type {Permission} from "@/lib/team/permissions";
import {filePanel,mutateAssignedFile} from "@/lib/team/files";

type FilePage = "/designs" | "/mockup-templates" | "/trash";

async function submit(shop:string,page:FilePage,form:FormData){
  "use server";
  const session=await requireSharedSession(shop);
  const task=form.get("action");
  const destination = page === "/designs" ? "/designs" : page === "/mockup-templates" ? "/mockup-templates" : "/trash";
  const actions = {
    "/designs": ["designs.upload","designs.delete","designs.edit","designs.folder"],
    "/mockup-templates": ["mockups.edit"],
    "/trash": ["trash.restore"],
  };
  let result="blocked";
  try {
    if (task === "designs.delete" && form.get("confirmed") !== "yes") throw Error("Confirm removal");
    if (typeof task === "string" && actions[destination].includes(task)) {
      if (task === "designs.edit" || task === "designs.folder") {
        if (await changeAssigned(session, shop, form)) result="saved";
      } else {
        await mutateAssignedFile(session,shop,form);
        result="saved";
      }
    }
  } catch { /* Return no Drive or database details. */ }
  revalidatePath(destination);
  redirect(destination+"?result="+result);
}

const row="flex flex-wrap items-center gap-2";
const field="rounded-lg border bg-background px-3 py-2 min-w-0";
const primary="inline-flex items-center gap-2 rounded-lg px-3 py-2 bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90";

export async function Files({session,id,keys,page}:{session:AuthSession;id:string;keys:Permission[];page:FilePage}){
  const has=(key:Permission)=>keys.includes(key);
  const permission = { "/designs":"designs.view", "/mockup-templates":"mockups.view", "/trash":"trash.restore" } as const;
  if (!has(permission[page])) return null;
  const locale=await getLocale(), d=assignedFiles[locale], ui=sharedLibrary[locale];
  const send=submit.bind(null,id,page);
  const [data, folders] = await Promise.all([
    filePanel(session,id,[permission[page]]),
    page === "/designs" ? readAssigned(session,id,"designs.view",()=>prisma.section.findMany({
      select:{id:true,code:true,tags:true},
    })) : [],
  ]);
  const metadata = new Map(folders.map(folder=>[folder.id,folder]));
  function target(action:Permission,record:string){
    return <>
      <input type="hidden" name="action" value={action}/>
      <input type="hidden" name="record" value={record}/>
    </>;
  }
  function link(action:Permission,record:string,name:string){
    const query=new URLSearchParams({shop:id,action,record});
    return <a download className="inline-flex max-w-full items-center gap-2 break-all text-primary hover:underline" href={"/api/assigned/file?"+query.toString()}><Download className="size-4 shrink-0" aria-hidden />{d.download} · {name}</a>;
  }
  function uploader(record:string,newSku=false){
    if(!has("designs.upload"))return null;
    return <form action={send} className="flex flex-wrap items-center gap-2">
      {target("designs.upload",record)}
      {newSku && <input type="hidden" name="new" value="1"/>}
      <input className={field+" w-full max-w-sm file:mr-3 file:font-medium"} type="file" name="file" aria-label={d.upload} required accept="image/png,image/jpeg,image/webp"/>
      <button type="submit" className={primary}><Upload className="size-4" aria-hidden />{newSku ? d.newSku+" · " : ""}{d.upload}</button>
    </form>;
  }
  if (page === "/designs") return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-base font-medium">{ui.folders} <Badge variant="secondary">{data.designs.length}</Badge></h2>
      {has("designs.folder") && <details className="min-w-0">
        <summary className={primary+" cursor-pointer"}><FolderOpen className="size-4" aria-hidden />{ui.folder}</summary>
        <form action={send} className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4">
          {target("designs.folder","")}
          <label className="grid gap-1">{ui.folderName}<input className={field} required name="name"/></label>
          <label className="grid gap-1">{ui.prefix}<input className={field} required name="code" minLength={2} pattern="[A-Za-z0-9]{2,6}" maxLength={6}/></label>
          <button type="submit" className={primary}>{ui.create}</button>
        </form>
      </details>}
    </div>
    {has("designs.upload") && <p className="text-muted-foreground">{d.uploadHint}</p>}
    {has("designs.delete") && <p className="text-muted-foreground">{d.removeHint}</p>}
    {!data.designs.length && <p className="rounded-xl border border-dashed p-8 text-center">{ui.empty}</p>}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {data.designs.map(section=>{
        const folder=metadata.get(section.id);
        if(!folder)return null;
        const owned=section.homeShopId===id;
        const tags=parseTags(folder.tags);
        return <details key={section.id} className="space-y-3 rounded-xl border bg-card p-4 shadow-sm open:col-span-full">
          <summary className="cursor-pointer font-semibold">
            <FolderOpen className="mx-2 inline size-5 text-muted-foreground" aria-hidden />
            {section.name} <span className="ml-2 font-mono text-xs text-muted-foreground">{folder.code}</span>
            <span className="float-right inline-flex items-center gap-1">
              {!owned && <Badge variant="outline">{ui.shared}</Badge>}
              <Badge variant="secondary">{section.skus.length} SKU</Badge>
            </span>
          </summary>
          {!!tags.length && <ul className={row}>{tags.map((tag,index)=><li key={index}><Badge variant="outline">{tag}</Badge></li>)}</ul>}
          {has("designs.edit") && owned && <form action={send} className="flex flex-wrap items-end gap-2">
            {target("designs.edit",section.id)}
            <label className="grid grow gap-1">{ui.tags}
              <input className={field} name="tags" defaultValue={tags.join(", ")}/>
              <span className="text-xs text-muted-foreground">{ui.tagNote}</span>
            </label>
            <button type="submit" className={field}>{ui.saveTags}</button>
          </form>}
          {owned && uploader(section.id,true)}
          {section.skus.map(sku=><article key={sku.id} className="space-y-2 rounded-lg border p-3">
            <strong className="font-mono">{sku.code}</strong>
            {owned && uploader(sku.id)}
            {sku.designs.map((design,index)=><div key={design.id} className={row+" border-t pt-2"}>
              <span className="font-medium">#{design.number}</span>
              {design.files.map(file=><span className="min-w-0 break-all" key={file.id}>{has("designs.download")?link("designs.download",file.id,file.fileName):file.fileName}</span>)}
              {owned && index===sku.designs.length-1 && has("designs.delete") &&
                <details className="ml-auto">
                  <summary className="cursor-pointer text-destructive">{d.remove}</summary>
                  <form action={send} className="mt-2 flex flex-wrap items-center gap-2">
                    {target("designs.delete",design.id)}
                    <label className="inline-flex items-center gap-2"><input type="checkbox" required name="confirmed" value="yes"/>{ui.confirm}</label>
                    <button type="submit" className={field+" text-destructive"}>{d.remove}</button>
                  </form>
                </details>}
            </div>)}
          </article>)}
        </details>;
      })}
    </div>
  </div>;

  if (page === "/mockup-templates") return <div className="space-y-4">
    {has("mockups.edit") && <p className="text-muted-foreground">{d.privateOnly}</p>}
    {!data.mockups.length && <p className="rounded-xl border border-dashed p-8 text-center">{d.empty}</p>}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {data.mockups.map(m=><Card key={m.id} size="sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ImageIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden/>
            <span className="min-w-0 break-all">{m.viewLabel||m.fileName}</span>
            {m.homeShopId!==id && <Badge variant="outline">{ui.shared}</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {m.viewNote && <p className="break-words text-muted-foreground">{m.viewNote}</p>}
          {has("mockups.download")?link("mockups.download",m.id,m.fileName):<p className="break-all">{m.fileName}</p>}
          {has("mockups.edit") && m.homeShopId===id && <details className="border-t pt-3">
            <summary className="cursor-pointer font-medium">{ui.edit}</summary>
            <form action={send} className="mt-3 flex flex-wrap gap-3">
              {target("mockups.edit",m.id)}
              <label className="grid w-full gap-1">{d.label}<input required className={field} name="label" defaultValue={m.viewLabel} maxLength={60}/></label>
              <label className="grid w-full gap-1">{d.note}<textarea className={field} name="note" defaultValue={m.viewNote} maxLength={500}/></label>
              <button type="submit" className={primary}>{d.save}</button>
            </form>
          </details>}
        </CardContent>
      </Card>)}
    </div>
  </div>;

  return <Card>
    <CardHeader><CardTitle>{d.trash}</CardTitle></CardHeader>
    <CardContent className="divide-y">
      {!data.trash.length && <p className="text-muted-foreground">{d.empty}</p>}
      {data.trash.map(entry=><form key={entry.id} action={send} className={row+" justify-between py-3"}>
        {target("trash.restore",entry.id)}
        <strong className="break-all">{entry.label}</strong>
        <span className="text-muted-foreground">{d.ends} {entry.expiresAt.toISOString().slice(0,10)} UTC</span>
        <button className={primary} type="submit"><RotateCcw className="size-4" aria-hidden/>{d.restore}</button>
      </form>)}
    </CardContent>
  </Card>;
}

function parseTags(raw:string) {
  try {
    const values:unknown=JSON.parse(raw);
    return Array.isArray(values) ? values.filter((tag):tag is string=>typeof tag==="string") : [];
  } catch {
    return [];
  }
}
