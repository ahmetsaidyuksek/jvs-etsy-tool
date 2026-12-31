import { outputSize } from "@/lib/mockups/plan";
import type { Finish } from "./fabric";
import { surface, type Photo, type Fit } from "./images";
import { printFabric } from "./render-fabric";

// Limit peak memory during the full resolution displacement pass.
const exportSide = 2400;

export function downloadSize(photo: Photo) {
  const { width, height } = outputSize(photo.width, photo.height, exportSide);
  return width + " × " + height;
}

export async function downloadPrint(blank: Photo, art: Photo, fit: Fit, finish: Finish) {
  const target = surface(1, 1);
  try {
    printFabric(target, blank, art, fit, finish, exportSide);
    const blob = await new Promise<Blob | null>(resolve => target.toBlob(resolve, "image/png"));
    if (!blob) throw Error("png");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "mockup-lab.png";
    try {
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  } finally {
    target.width = target.height = 1;
  }
}
