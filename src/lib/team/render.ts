import "server-only";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import sharp from "sharp";
import { drawBadges, type MockupBadges } from "@/lib/mockups/badges";
import { outputSize, type PlanMockup, type RenderJob } from "@/lib/mockups/plan";
import { composeToCanvas, type AnyCanvas, type DrawableImage } from "@/lib/mockups/render";

// Keep source pixels and Drive credentials server-side. Only normalized raster
// buffers reach the canvas decoder. The browser renderer uses the same geometry.
async function decode(bytes:Buffer,cap:number):Promise<DrawableImage>{
  const source=sharp(bytes,{limitInputPixels:64_000_000,failOn:"error"});
  const meta=await source.metadata();
  if(!["png","jpeg","webp"].includes(meta.format)|| (meta.pages??1)!==1)throw Error("Unsupported source");
  const raster=await source.rotate().resize({width:cap,height:cap,fit:"inside",withoutEnlargement:true}).png().toBuffer();
  const image=await loadImage(raster);
  return {source:image as unknown as CanvasImageSource,width:image.width,height:image.height};
}
export async function renderAssignedCover(mockup:PlanMockup,job:RenderJob,badges:MockupBadges,read:(id:string)=>Promise<Buffer>){
  const blank=await decode(await read(mockup.driveFileId),2400);
  const {width,height}=outputSize(blank.width,blank.height);
  const images=new Map<string,DrawableImage>();
  const items=[];
  let pixels=0;
  for(const item of job.items){
    let image=images.get(item.driveFileId);
    if(!image){
      image=await decode(await read(item.driveFileId),2400);
      pixels+=image.width*image.height;
      if(pixels>30_000_000)throw Error("Combined design size exceeded");
      images.set(item.driveFileId,image);
    }
    items.push({area:item.area,image});
  }
  if(!items.length)throw Error("Missing design");
  const canvas=createCanvas(width,height);
  composeToCanvas(canvas as unknown as AnyCanvas,{blank,items,width,height},
    (w,h)=>createCanvas(w,h) as unknown as AnyCanvas);
  const isChart=/color chart/i.test(mockup.garmentType+" "+mockup.viewLabel);
  if(badges.enabled) drawBadges(canvas.getContext("2d") as unknown as CanvasRenderingContext2D,width,height,badges,isChart?null:job.colorValue);
  return canvas.encode("jpeg",92);
}
