import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSharedSession } from "@/lib/team/selection";
import type { AuthSession } from "@/lib/auth/store";
import { getLocale } from "@/lib/i18n/server";
import { assignedGeneration } from "@/lib/i18n/dictionaries/assigned-generation";
import { generationOptions, generateAssigned } from "@/lib/team/generation";
import { GenerateButton } from "./generate-button";

async function submit(id:string,form:FormData){
  "use server";
  const session=await requireSharedSession(id);
  const result=await generateAssigned(session,id,{
    skuId:form.get("skuId"),profileId:form.get("profileId"),cover:form.get("cover")==="on"
  }).catch(()=>"blocked");
  revalidatePath("/listings");
  redirect("/listings?"+new URLSearchParams({generate:result})+"#generate");
}

export async function Generate({session,id,cover,result}:{session:AuthSession;id:string;cover:boolean;result?:string}){
  const d=assignedGeneration[await getLocale()];
  const options=await generationOptions(session,id).catch(()=>null);
  const control="rounded-md border bg-background px-3 py-2 w-full mt-1";
  return <section id="generate" className="scroll-mt-24 rounded-xl border bg-card p-5 space-y-3">
    <h2>{d.title}</h2>
    {result&&<p role="status" className="rounded-md bg-muted p-3">{result==="created"?d.created:result==="duplicate"?d.duplicate:d.blocked}</p>}
    {!options?<p>{d.blocked}</p>:!options.profiles.length||!options.skus.length?<p>{d.empty}</p>:<>
      <p className="text-muted-foreground">{d.help}</p>
      <form action={submit.bind(null,id)} className="flex flex-wrap items-end gap-3">
        <label className="grow">{d.sku}<select className={control} name="skuId" required defaultValue=""><option disabled value="">—</option>
          {options.skus.map(s=><option key={s.id} value={s.id}>{s.code}</option>)}</select></label>
        <label className="grow">{d.profile}<select className={control} name="profileId" required defaultValue=""><option disabled value="">—</option>
          {options.profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {cover&&<label className="basis-full flex items-center gap-2 py-2"><input type="checkbox" name="cover"/>{d.cover}</label>}
        <GenerateButton idle={d.submit} pending={d.saving}/>
      </form>
    </>}
  </section>;
}
