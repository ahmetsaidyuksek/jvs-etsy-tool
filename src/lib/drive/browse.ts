// Uygulama icindeki Drive gezgini (sunucu): klasor icerigi, yol (breadcrumb) ve ad aramasi.
// Tum Drive izni (drive) varsa Drive'im, Benimle paylasilanlar ve Uygulama klasoru gezilir; yalnizca drive.file varsa
// uygulama kendi dosyalarini gorur (pencerede yeniden baglanma uyarisi ve "Google'dan sec" yedegi).
import "server-only";
import { requireDriveOwner } from "./connection";
import { getBusinessScope } from "@/lib/business-scope";
import { encrypt } from "@/lib/crypto";
import { DriveError, FOLDER_MIME, driveJson, getConnectionInfo, getFile, hasFullDrive } from "@/lib/drive";

export type BrowseItem = { thumbnailGrant?: string; id: string; name: string; mimeType: string; isFolder: boolean; sizeBytes: number | null; modifiedTime: string | null };
export type BrowseScope = "my" | "shared" | "app";
export type BrowseResult = {
  folder: { id: string; name: string } | null;
  path: { id: string; name: string }[];
  items: BrowseItem[];
  rootId: string | null;
  truncated: boolean;
  /** Tum Drive izni var mi (yoksa yalnizca uygulama klasoru) */
  full: boolean;
  scope: BrowseScope;
};

const MAX_ITEMS = 500;
const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

function toItem(f: { id: string; name: string; mimeType?: string; size?: string; modifiedTime?: string }): BrowseItem {
  const mimeType = f.mimeType ?? "";
  return { id: f.id, name: f.name, mimeType, isFolder: mimeType === FOLDER_MIME, sizeBytes: f.size ? Number(f.size) : null, modifiedTime: f.modifiedTime ?? null };
}

/** Klasorden yukari yol (en fazla 12 adim); `stopAt` verilirse orada durur (uygulama klasoru). */
async function pathTo(folderId: string, stopAt: string | null): Promise<{ id: string; name: string }[]> {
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
    if (stopAt && (id === stopAt || f.id === stopAt)) break;
    id = f.parents?.[0];
  }
  return out;
}

/** Bir klasorun icerigi, paylasilanlar ya da (query verilirse) ad aramasi. Klasorler once, sonra dosyalar; ada gore. */
export async function browseDrive(opts: { folderId?: string | null; query?: string; mode: "folder" | "files"; mimeTypes?: string[]; scope?: BrowseScope }): Promise<BrowseResult> {
  await requireDriveOwner();
  const conn = await getConnectionInfo();
  if (!conn) throw new DriveError("Connect Google Drive in Settings.", null);
  const full = hasFullDrive(conn.scopes);
  const rootId = conn.rootFolderId ?? null;
  const scope: BrowseScope = !full ? "app" : (opts.scope ?? "my");
  const folderId = opts.folderId || (scope === "app" ? rootId || "root" : "root");
  const shared = scope === "shared" && !opts.folderId;
  const q = ["trashed=false"];
  const query = (opts.query ?? "").trim().slice(0, 100);
  if (query) q.push(`name contains '${esc(query)}'`);
  else if (shared) q.push("sharedWithMe = true");
  else q.push(`'${esc(folderId)}' in parents`);
  const mimes = (opts.mimeTypes ?? []).filter((m) => /^[\w.+-]+\/[\w.+-]+$/.test(m));
  if (opts.mode === "files" && mimes.length) q.push(`(mimeType='${FOLDER_MIME}' or ${mimes.map((m) => `mimeType='${m}'`).join(" or ")})`);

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

  const path: { id: string; name: string }[] = query || shared ? [] : await pathTo(folderId, scope === "app" ? rootId : null);
  // drive.file ile kok klasorun adi okunamayabilir: baglantidaki adi kullan
  if (!query && !shared && path.length === 0 && rootId && folderId === rootId) path.push({ id: rootId, name: conn.rootFolderName ?? "Drive" });
  const { workspaceId, accountId } = await getBusinessScope();
  const expires = Date.now() + 30 * 60_000;
  for (const item of items) {
    if (/^(image|video)\//.test(item.mimeType)) {
      item.thumbnailGrant = encrypt(JSON.stringify(["drive-thumbnail", workspaceId, accountId, item.id, expires]));
    }
  }
  return { folder: path.at(-1) ?? null, path, items, rootId, truncated, full, scope };
}
