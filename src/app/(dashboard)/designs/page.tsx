import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { DesignFolders } from "@/components/designs/design-folders";
import { TaggedFiles } from "@/components/tagged-files";
import { tagLabels } from "@/lib/i18n/dictionaries/tags";
import Link from "@/components/ui/navigation-link";
import { ArrowLeft } from "lucide-react";
import { Suspense } from "react";
import { connection } from "next/server";
import { DesignSections } from "@/components/designs/design-sections";
import { WizardUpload } from "@/components/wizard/wizard-upload";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { getConnectionInfo } from "@/lib/drive";
import { listSections } from "@/lib/repositories/sections";

type Search = Promise<Record<string,string|string[]|undefined>>;

async function DesignsContent({searchParams}:{searchParams:Search}) {
  await connection();
  await requireOwnerWorkspaceSession();
  const {t,locale}=await getT();
  const query=await searchParams;
  if(query.view==="folders") return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{t("sections.folders")}</h1>
      <Link href="/designs" className={buttonVariants({ variant:"outline" })}><ArrowLeft className="size-4"/>{t("designLibrary.back")}</Link>
    </div>
    <DesignFolders />
  </>;
  if(query.view==="upload"){
    const [sections,drive]=await Promise.all([listSections(),getConnectionInfo()]);
    const active=sections.filter(s=>s.isActive).map(s=>({id:s.id,name:s.name,code:s.code,nextSkuNumber:s.nextSkuNumber,freeSkuNumbers:s.freeSkuNumbers}));
    const selected=typeof query.section==="string"&&active.some(s=>s.id===query.section)?query.section:undefined;
    return <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.designs")} / {t("nav.items.upload")}</h1><p className="text-muted-foreground">{t("gen.uploadPageHint")}</p></div>
        <Link href="/designs" className={buttonVariants({ variant:"outline" })}><ArrowLeft className="size-4"/>{t("designLibrary.back")}</Link>
      </div>
      <WizardUpload sections={active} driveConnected={drive!==null} initialSectionId={selected}/>
    </>;
  }
  const sections=await prisma.section.findMany({
    orderBy:[{sortOrder:"asc"},{name:"asc"}],
    select:{id:true,name:true,code:true,isActive:true,_count:{select:{skus:true}},skus:{
      where:{files:{some:{status:"uploaded",driveFileId:{not:null}}}},
      orderBy:[{updatedAt:"desc"},{id:"asc"}],take:4,select:{id:true},
    }},
  });
  return <>
    <div><h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.designs")}</h1><p className="text-muted-foreground">{t("designLibrary.subtitle")}</p></div>
    <div className="flex flex-wrap gap-2"><Link href="/designs?view=folders" className={buttonVariants({ variant:"outline" })}>{t("sections.folders")}</Link>
    <Link href="/groups?tab=resources&kind=SkuDesign" className={buttonVariants({variant:"outline"})}>{tagLabels[locale].rules}</Link></div>
    <TaggedFiles/>
    <DesignSections sections={sections.map(s=>({id:s.id,name:s.name,code:s.code,isActive:s.isActive,skuCount:s._count.skus,previewSkuIds:s.skus.map(sku=>sku.id)}))}/>
  </>;
}

function DesignsPage({searchParams}:{searchParams:Search}) {
  return <div className="mx-auto w-full max-w-[1800px] space-y-6">
    <Suspense fallback={<Skeleton className="h-72 w-full"/>}><DesignsContent searchParams={searchParams}/></Suspense>
  </div>;
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/designs" {...props} owner={()=><DesignsPage {...props}/>}/>;
}
