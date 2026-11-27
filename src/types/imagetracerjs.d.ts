declare module "imagetracerjs" {
  export type Palette = { r: number; g: number; b: number; a: number }[];
  export type TraceData = {
    layers: unknown[][];
    palette: Palette;
    width: number;
    height: number;
  };
  export type ImageDataLike = { width: number; height: number; data: Uint8ClampedArray };
  const ImageTracer: {
    imagedataToTracedata(imgd: ImageDataLike, options: object): TraceData;
    getsvgstring(tracedata: TraceData, options: object): string;
    imagedataToSVG(imgd: ImageDataLike, options: object): string;
  };
  export default ImageTracer;
}
