import { getBusinessScope } from "@/lib/business-scope";
import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { cleanedSupplierNames } from "./product-spec";

export async function listSupplierNames(){
  return (await prisma.catalogSupplier.findMany({orderBy:{name:"asc"},select:{name:true}})).map(s=>s.name);
}
export async function syncModelSuppliers(tx:Prisma.TransactionClient, modelId:string, names:readonly string[]) {
  const links=cleanedSupplierNames(names);
  const ids:string[]=[];
  for(const supplier of links) {
    const row=await tx.catalogSupplier.upsert({where:{workspaceId_normalizedName:{workspaceId:(await getBusinessScope()).workspaceId,normalizedName:supplier.normalizedName}},create:supplier,update:{},select:{id:true}});
    ids.push(row.id);
  }
  await tx.catalogModelSupplier.deleteMany({where:{modelId,supplierId:{notIn:ids}}});
  for(const supplierId of ids) await tx.catalogModelSupplier.upsert({where:{modelId_supplierId:{modelId,supplierId}},create:{modelId,supplierId},update:{}});
}
