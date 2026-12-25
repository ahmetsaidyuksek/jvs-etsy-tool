"use server";

import {withAccountDrive} from "@/lib/business-scope";
import {saveDraft} from "@/lib/drive/template-store";

export async function saveTemplateDraft(input:unknown,revision:string){
  return withAccountDrive(async()=>{
    try{return await saveDraft(input,revision);}
    catch{return null;}
  });
}
