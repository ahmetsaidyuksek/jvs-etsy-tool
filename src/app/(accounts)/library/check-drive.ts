"use server";
import {requireOwnerWorkspaceSession} from "@/lib/auth";
import {platformPrisma} from "@/lib/db";
import {checkReferences,reviewReferences,reviewRequest} from "@/lib/library-review";

export async function checkDrive(input:unknown){
  const session=await requireOwnerWorkspaceSession();
  const {items,offset}=reviewRequest.parse(input);
  const refs=await reviewReferences(platformPrisma,session.workspaceId,items);
  return checkReferences(refs,offset);
}
