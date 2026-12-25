"use server";
import { withAccountDrive } from "@/lib/business-scope";
import { editDestination } from "@/lib/drive/folder-editor";
import { logActivity } from "@/lib/activity/log";

export async function updateFolder(input:unknown){
  return withAccountDrive(async()=>{
    try{
      const {nodes,revision}=await editDestination(input);
      await logActivity({action:"settings.drive_root",entityType:"settings",label:"Updated a Drive folder destination"});
      return {ok:true as const,plan:{nodes,revision}};
    }catch(err){
      return {ok:false as const,stale:err instanceof Error&&err.message==="stale"};
    }
  });
}
