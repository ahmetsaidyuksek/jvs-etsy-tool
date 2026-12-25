"use server";

import {withAccountDrive} from "@/lib/business-scope";
import {saveDraft} from "@/lib/drive/template-store";

export async function saveTemplateDraft(input:unknown,revision:string,apply=false){
  return withAccountDrive(async()=>{
    try{return await saveDraft(input,revision,apply===true);}
    catch(error){return error instanceof Error&&error.message.startsWith("Check duplicate")?"conflict" as const:null;}
  });
}
