import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { listDirectoryBrands,getDirectoryBrand } from "@/lib/brand-catalog/brand-directory";
import { loadTaxonomyTree } from "@/lib/etsy/load-options";
import { BrandDirectory,DirectoryBrandDetail } from "@/components/catalog/brand-directory";
import { CatalogTabs } from "@/components/catalog/catalog-tabs";
import { Skeleton } from "@/components/ui/skeleton";

type Params=Promise<{brand?:string|string[]}>;
async function Content({searchParams}:{searchParams:Params}) {
  await connection();
  await requireOwnerWorkspaceSession();
  const {brand}=await searchParams;
  if(typeof brand==="string"&&brand){
    const [detail,taxonomy]=await Promise.all([getDirectoryBrand(brand),loadTaxonomyTree().catch(()=>[])]);
    if(!detail)notFound();
    const paths=new Map(taxonomy.map(n=>[n.id,n.path]));
    return <DirectoryBrandDetail key={detail.id} brand={{id:detail.id,name:detail.name}} models={detail.models.map(m=>({...m,path:(m.taxonomyId!==null?paths.get(m.taxonomyId):undefined)??[m.category,m.subcategory].filter(Boolean).join(" / ")}))}/>;
  }
  return <BrandDirectory brands={await listDirectoryBrands()}/>;
}
export default function BrandsPage({searchParams}:{searchParams:Params}) {
  return <div className="mx-auto w-full max-w-[1600px] space-y-5"><CatalogTabs active="brands"/><Suspense fallback={<Skeleton className="h-96 w-full"/>}><Content searchParams={searchParams}/></Suspense></div>;
}
