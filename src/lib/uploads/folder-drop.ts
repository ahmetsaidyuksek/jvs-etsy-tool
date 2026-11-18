// Tarayici tarafi: klasor birakma (webkitGetAsEntry ozyinelemesi) ve klasor secici (webkitdirectory) yardimcilari.
import { folderOfPath } from "./grouping";

/** `folder`: dosyanin klasor yolu ("Kok/Alt"); klasorden gelmediyse null. */
export type PickedFile = { file: File; folder: string | null };
export type PickResult = { picked: PickedFile[]; truncated: boolean };

export const MAX_SCAN_FILES = 2000;
const MAX_DEPTH = 8;

function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (batch.length === 0) resolve(all);
        else {
          all.push(...batch);
          next();
        }
      }, reject);
    next();
  });
}

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

/**
 * Birakilan ogeleri (dosya + klasor) gezer. `webkitGetAsEntry` yalnizca birakma olayi sirasinda (senkron) cagrilabilir;
 * bu yuzden bu fonksiyon olay isleyicisinde `await`'ten ONCE cagrilmalidir. Gizli dosyalar (.ile baslayan) atlanir.
 */
export function readDrop(dt: DataTransfer): Promise<PickResult> {
  const entries: FileSystemEntry[] = [];
  const loose: File[] = [];
  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind !== "file") continue;
    const entry = typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null;
    if (entry) entries.push(entry);
    else {
      const f = item.getAsFile();
      if (f) loose.push(f);
    }
  }
  if (entries.length === 0 && loose.length === 0) {
    return Promise.resolve({ picked: Array.from(dt.files).map((file) => ({ file, folder: null })), truncated: false });
  }
  return walk(entries, loose);
}

async function walk(entries: FileSystemEntry[], loose: File[]): Promise<PickResult> {
  const picked: PickedFile[] = loose.map((file) => ({ file, folder: null }));
  let truncated = false;
  async function visit(entry: FileSystemEntry, depth: number, inFolder: boolean): Promise<void> {
    if (picked.length >= MAX_SCAN_FILES) {
      truncated = true;
      return;
    }
    if (entry.name.startsWith(".")) return;
    if (entry.isFile) {
      try {
        const file = await fileOf(entry as FileSystemFileEntry);
        picked.push({ file, folder: inFolder ? folderOfPath(entry.fullPath) : null });
      } catch {
        // Okunamayan dosya atlanir.
      }
      return;
    }
    if (entry.isDirectory && depth < MAX_DEPTH) {
      let children: FileSystemEntry[] = [];
      try {
        children = await readAllEntries((entry as FileSystemDirectoryEntry).createReader());
      } catch {
        return;
      }
      for (const c of children) await visit(c, depth + 1, true);
    }
  }
  for (const e of entries) await visit(e, 0, false);
  return { picked, truncated };
}

/** `<input type=file>` listesi: webkitdirectory ile secildiyse `webkitRelativePath` klasoru verir. */
export function fromFileList(list: FileList | File[]): PickResult {
  const picked: PickedFile[] = [];
  for (const file of Array.from(list)) {
    if (file.name.startsWith(".")) continue;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
    picked.push({ file, folder: rel ? folderOfPath(rel) : null });
  }
  const truncated = picked.length > MAX_SCAN_FILES;
  return { picked: truncated ? picked.slice(0, MAX_SCAN_FILES) : picked, truncated };
}
