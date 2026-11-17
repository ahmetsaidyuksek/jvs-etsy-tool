// Tarayıcı tarafı yükleme yardımcıları (yalnızca istemcide çalışır).
// Dosya baytları doğrudan Google'ın resumable yükleme adresine PUT edilir; sunucumuzdan geçmez.

export type PutResult = { id: string };

/**
 * XMLHttpRequest ile PUT (fetch yükleme ilerlemesi vermez). Başarıda Drive'ın döndürdüğü JSON'dan dosya kimliğini alır.
 */
export function putFile(
  uploadUrl: string,
  file: Blob,
  mimeType: string,
  onProgress: (loaded: number, total: number) => void,
): Promise<PutResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", mimeType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onerror = () => reject(new Error("Ağ hatası: dosya Drive'a gönderilemedi."));
    xhr.ontimeout = () => reject(new Error("Yükleme zaman aşımına uğradı."));
    xhr.onabort = () => reject(new Error("Yükleme iptal edildi."));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const body = JSON.parse(xhr.responseText) as { id?: unknown };
          if (typeof body.id === "string" && body.id) {
            resolve({ id: body.id });
            return;
          }
        } catch {
          // Aşağıdaki hata döner.
        }
        reject(new Error("Drive yanıtı beklenmedik biçimde."));
        return;
      }
      reject(new Error(xhr.status === 404 || xhr.status === 410 ? "Yükleme oturumu süresi doldu; tekrar deneyin." : `Drive yüklemeyi reddetti (${xhr.status}).`));
    };
    xhr.send(file);
  });
}

/** Görevleri en fazla `limit` eş zamanlılıkla çalıştırır. */
export async function runPool<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        await fn(items[i]);
      }
    }),
  );
}
