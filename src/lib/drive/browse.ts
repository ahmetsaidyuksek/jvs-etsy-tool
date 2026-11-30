// Uygulama icindeki Drive gezgini (sunucu): klasor icerigi, yol (breadcrumb) ve ad aramasi.
// drive.file kapsaminda uygulama yalnizca kendi olusturdugu ya da Google seciciyle verilen dosyalari gorur;
// disaridaki dosyalar icin pencerede "Google'dan sec" yedegi vardir.
import "server-only";
import { DriveError, FOLDER_MIME, driveJson, getConnectionInfo, getFile } from "@/lib/drive";

export type BrowseItem = { id: string; name: string; mimeType: string; isFolder: boolean; sizeBytes: number | null; modifiedTime: string | null };
export type BrowseResult = { folder: { id: string; name: string } | null; path: { id: string; name: string }[]; items: BrowseItem[]; rootId: string | null; truncated: boolean };

const MAX_ITEMS = 500;
const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

function toItem(f: { id: string; name: string; mimeType?: string; size?: string; modifiedTime?: string }): BrowseItem {
  const mimeType = f.mimeType ?? "";
  return { id: f.id, name: f.name, mimeType, isFolder: mimeType === FOLDER_MIME, sizeBytes: f.size ? Number(f.size) : null, modifiedTime: f.modifiedTime ?? null };
}

/** Klasorden koke kadar yol (en fazla 12 adim); kok uygulamanin ana klasorudur. */
async function pathTo(folderId: string, rootId: string | null): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  let id: string | undefined = folderId;
  for (let i = 0; i < 12 && id; i++) {
    let f: { id: string; name: string; parents?: string[] };
    try {
      f = await getFile(id, "id,name,parents");
    } catch {
      break;
    }
    out.unshift({ id: f.id, name: f.name });
    if (id === rootId) break;
    id = f.parents?.[0];
  }
  return out;
}

/** Bir klasorun icerigi ya da (query verilirse) ad aramasi. Klasorler once, sonra dosyalar; ada gore. */
export async function browseDrive(opts: { folderId?: string | null; query?: string; mode: "folder" | "files"; mimeTypes?: string[] }): Promise<BrowseResult> {
  const conn = await getConnectionInfo();
  if (!conn) throw new DriveError("Google Drive bağlı değil. Ayarlar → Google Drive.", null);
  const rootId = conn.rootFolderId ?? null;
  const folderId = opts.folderId || rootId || "root";
  const q = ["trashed=false"];
  const query = (opts.query ?? "").trim().slice(0, 100);
  if (query) q.push(`name contains '${esc(query)}'`);
  else q.push(`'${esc(folderId)}' in parents`);
  const mimes = (opts.mimeTypes ?? []).filter((m) => /^[\w.+-]+\/[\w.+-]+$/.test(m));
  if (opts.mode === "folder") q.push(`mimeType='${FOLDER_MIME}'`);
  else if (mimes.length) q.push(`(mimeType='${FOLDER_MIME}' or ${mimes.map((m) => `mimeType='${m}'`).join(" or ")})`);

  const items: BrowseItem[] = [];
  let pageToken: string | undefined;
  let truncated = false;
  do {
    const page = await driveJson<{ files?: { id: string; name: string; mimeType?: string; size?: string; modifiedTime?: string }[]; nextPageToken?: string }>("/files", {
      q: q.join(" and "),
      fields: "nextPageToken,files(id,name,mimeType,size,modifiedTime)",
      pageSize: 200,
      pageToken,
      orderBy: "folder,name",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    items.push(...(page.files ?? []).map(toItem));
    pageToken = page.nextPageToken;
    if (items.length >= MAX_ITEMS && pageToken) {
      truncated = true;
      break;
    }
  } while (pageToken);

  const path = query ? [] : await pathTo(folderId, rootId);
  return { folder: path.at(-1) ?? null, path, items, rootId, truncated };
}
