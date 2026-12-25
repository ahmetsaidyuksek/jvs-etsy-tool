"use server";
import { withAccountDrive } from "@/lib/business-scope";
import {planMoves,applyMoves} from "@/lib/drive/migrate";
import {logActivity} from "@/lib/activity/log";

export async function previewMoves(page:number){
  return withAccountDrive(async () => {
    try{
      const {moves,skipped,current,pages,revision}=await planMoves(page);
      return {page,pages,revision,skipped,current,items:moves.map(({name,from,to})=>({name,from,to}))};
    }catch{return null}
  });
}

export async function confirmMoves(page:number,revision:string){
  return withAccountDrive(async () => {
    try{
      const result=await applyMoves(page,revision);
      await logActivity({action:"settings.drive_root",entityType:"settings",label:"Reviewed Drive migration",details:result,level:result.failed?"warn":"info"});
      return {ok:true as const,...result};
    }catch(error){
      return {ok:false as const,stale:error instanceof Error&&error.message==="stale"};
    }
  });
}
