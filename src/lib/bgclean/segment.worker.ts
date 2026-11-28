// Yapay zeka segmentasyonu (Web Worker): IS-Net "general use" (DIS, Apache-2.0) transformers.js ile tarayicida calisir.
// Model ilk kullanimda HuggingFace'ten indirilir (fp32 ~179 MB) ve tarayici onbellegine alinir.
// Not: BiRefNet_lite (MIT) denendi; Intel iGPU'da WebGPU "17 storage buffers" sinirina takildi, WASM'da bellek yetmedi.
import { AutoModel, Tensor, env } from "@huggingface/transformers";
import { MODEL_SIZE, modelOutputToMask, rgbaToModelInput } from "./mask";

export const MODEL_ID = "BritishWerewolf/IS-Net";

export type SegmentRequest = { type: "segment"; rgba: ArrayBuffer; useGpu: boolean };
export type SegmentResponse =
  | { type: "progress"; file: string; loaded: number; total: number }
  | { type: "stage"; stage: "load" | "infer"; device: "webgpu" | "wasm" }
  | { type: "mask"; mask: ArrayBuffer; size: number }
  | { type: "error"; message: string };

type Loaded = { model: Awaited<ReturnType<typeof AutoModel.from_pretrained>>; device: "webgpu" | "wasm" };
let loaded: Loaded | null = null;
let loading: Promise<Loaded> | null = null;

const post = (m: SegmentResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

async function load(useGpu: boolean): Promise<Loaded> {
  if (loaded) return loaded;
  if (loading) return loading;
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  const progress = (p: { status?: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status === "progress" && p.file && typeof p.loaded === "number" && typeof p.total === "number") {
      post({ type: "progress", file: p.file, loaded: p.loaded, total: p.total });
    }
  };
  loading = (async () => {
    if (useGpu) {
      try {
        post({ type: "stage", stage: "load", device: "webgpu" });
        const model = await AutoModel.from_pretrained(MODEL_ID, { device: "webgpu", dtype: "fp32", progress_callback: progress });
        loaded = { model, device: "webgpu" };
        return loaded;
      } catch {
        // WebGPU baslatilamadi: WASM'a dus
      }
    }
    post({ type: "stage", stage: "load", device: "wasm" });
    const model = await AutoModel.from_pretrained(MODEL_ID, { device: "wasm", dtype: "fp32", progress_callback: progress });
    loaded = { model, device: "wasm" };
    return loaded;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

let gpuBroken = false;

type Runner = (i: Record<string, unknown>) => Promise<Record<string, { data: ArrayLike<number> }>>;

async function infer(l: Loaded, tensor: Tensor): Promise<Uint8Array> {
  const sessions = (l.model as unknown as { sessions?: { model?: { inputNames?: string[] } } }).sessions;
  const inputName = sessions?.model?.inputNames?.[0] ?? "input";
  const out = await (l.model as unknown as Runner)({ [inputName]: tensor });
  const first = out.output_image ?? out[Object.keys(out)[0]];
  if (!first || first.data.length !== MODEL_SIZE * MODEL_SIZE) throw new Error("Model çıktısı beklenen boyutta değil.");
  return modelOutputToMask(first.data);
}

self.onmessage = async (e: MessageEvent<SegmentRequest>) => {
  if (e.data.type !== "segment") return;
  try {
    const input = rgbaToModelInput(new Uint8ClampedArray(e.data.rgba), MODEL_SIZE);
    const tensor = new Tensor("float32", input, [1, 3, MODEL_SIZE, MODEL_SIZE]);
    let mask: Uint8Array;
    try {
      const l = await load(e.data.useGpu && !gpuBroken);
      post({ type: "stage", stage: "infer", device: l.device });
      mask = await infer(l, tensor);
    } catch (err) {
      // WebGPU bazi donanimlarda calismaz (ornegin "Too many storage buffers"): WASM'a dus ve yeniden dene.
      if (!loaded || loaded.device !== "webgpu") throw err;
      gpuBroken = true;
      loaded = null;
      const l = await load(false);
      post({ type: "stage", stage: "infer", device: l.device });
      mask = await infer(l, new Tensor("float32", input, [1, 3, MODEL_SIZE, MODEL_SIZE]));
    }
    post({ type: "mask", mask: mask.buffer as ArrayBuffer, size: MODEL_SIZE }, [mask.buffer as ArrayBuffer]);
  } catch (err) {
    post({ type: "error", message: err instanceof Error ? err.message : "Model çalıştırılamadı." });
  }
};
