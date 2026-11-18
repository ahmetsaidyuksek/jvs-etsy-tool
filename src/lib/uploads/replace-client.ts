// Tarayici tarafi: var olan bir tasarimin dosyasini degistirme / arka-kol ekleme. B7a kontrolleri (cozunurluk, saydamlik,
// bos kenar kirpma, tekrar tespiti) calisir; sonra dosya dogrudan Drive'a yuklenir ve sunucu kaydi gunceller.
import { completeFileAction, completeReplaceAction, findDuplicateHashesAction, prepareDesignFileAction } from "@/app/(dashboard)/tasarim-yukle/actions";
import { removeDesignFileAction } from "@/app/(dashboard)/bolumler/actions";
import { FILE_ROLE_LABELS, type FileRole } from "@/lib/sections/types";
import { putFile } from "./browser";
import { describeKnownDuplicate } from "./checks/duplicates";
import { countIssues } from "./checks/quality";
import { analyzeFile, finalizeFile } from "./checks/runner";
import { fileIssues, trimOffer, type FileCheckState } from "./checks/state";
import { extensionOf } from "./naming";
import { MAX_FILE_BYTES } from "./types";

export type ReplaceOutcome = { ok: true; warning: string | null } | { ok: false; error: string; cancelled?: boolean };

type Mime = "image/png" | "image/jpeg" | "image/webp";

function mimeFor(file: File): Mime | null {
  const ext = extensionOf(file.name);
  const byExt: Mime | null = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : null;
  if (!byExt || (file.type && file.type !== byExt)) return null;
  return byExt;
}

export async function uploadDesignFile(args: {
  file: File;
  designId: string;
  role: FileRole;
  mode: "replace" | "add";
  /** Kullanici onayi (uyari/kirpma/tekrar sorulari); false donerse islem iptal edilir */
  confirm: (message: string) => boolean;
  onStep?: (text: string) => void;
}): Promise<ReplaceOutcome> {
  const { file, role } = args;
  const step = args.onStep ?? (() => undefined);
  const mime = mimeFor(file);
  if (!mime) return { ok: false, error: "Yalnızca PNG, JPG veya WEBP yüklenebilir (uzantı ve tür uyuşmalı)." };
  if (file.size === 0) return { ok: false, error: "Dosya boş." };
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: "Dosya 100 MB sınırını aşıyor." };

  step("Kontrol ediliyor…");
  const a = await analyzeFile(file);
  const check: FileCheckState = a.ok ? { state: "done", a } : { state: "error", error: a.error };
  const issues = fileIssues(role, mime, file.size, check);
  const counts = countIssues(issues);
  if (counts.block > 0) {
    return { ok: false, error: issues.filter((i) => i.level === "block").map((i) => i.message).join(" ") };
  }
  if (counts.warn > 0) {
    const text = issues.map((i) => `• ${i.message}`).join("\n");
    if (!args.confirm(`${FILE_ROLE_LABELS[role]} dosyası için uyarılar:\n${text}\n\nYine de yüklensin mi?`)) return { ok: false, error: "İptal edildi.", cancelled: true };
  }
  let trim = trimOffer(mime, check);
  if (trim && !args.confirm(`Görselin çevresindeki boş şeffaf kenarlar kırpılsın mı? (${trim.width}×${trim.height} piksele)`)) trim = null;

  step("Hazırlanıyor…");
  let fin;
  try {
    fin = await finalizeFile(file, trim);
  } catch {
    return { ok: false, error: "Dosya yüklemeye hazırlanamadı." };
  }
  if (fin.size > MAX_FILE_BYTES) return { ok: false, error: "Dosya kırpıldıktan sonra 100 MB sınırını aşıyor." };
  const blob = fin.blob ?? file;

  if (fin.hash) {
    const dup = await findDuplicateHashesAction([fin.hash]).catch(() => null);
    if (dup?.ok && dup.data.matches.length > 0) {
      const text = describeKnownDuplicate(dup.data.matches[0]);
      if (!args.confirm(`Bu dosya daha önce yüklenmiş: ${text}\n\nYine de yüklensin mi?`)) return { ok: false, error: "İptal edildi.", cancelled: true };
    }
  }

  step("Drive'a yükleniyor…");
  const prep = await prepareDesignFileAction({ designId: args.designId, role, mode: args.mode, mimeType: mime, size: fin.size, origin: window.location.origin });
  if (!prep.ok) return { ok: false, error: prep.error };
  const { skuFileId, uploadUrl } = prep.data;
  try {
    const { id } = await putFile(uploadUrl, blob, mime, () => undefined);
    if (args.mode === "replace") {
      const res = await completeReplaceAction({ skuFileId, driveFileId: id, contentHash: fin.hash, originalName: file.name });
      return res.ok ? { ok: true, warning: res.data.warning } : { ok: false, error: res.error };
    }
    const res = await completeFileAction({ skuFileId, driveFileId: id, contentHash: fin.hash });
    if (!res.ok) throw new Error(res.error);
    return { ok: true, warning: null };
  } catch (err) {
    if (args.mode === "add") await removeDesignFileAction(skuFileId).catch(() => undefined); // yarim kalan satiri temizle
    return { ok: false, error: err instanceof Error ? err.message : "Yükleme başarısız." };
  }
}
