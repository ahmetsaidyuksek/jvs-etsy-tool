// Google Picker anahtari tesisi: saf yardimcilar (test edilebilir). Anahtarin kendisi asla sonuca yazilmaz.

export type DiagnoseLine = { level: "ok" | "warn" | "error"; text: string };

/** Degerlerin bicimini denetler: API anahtari, proje numarasi ve OAuth istemcisiyle ayni proje mi. */
export function checkPickerShape(input: {
  apiKey?: string;
  projectNumber?: string;
  clientId?: string;
}): DiagnoseLine[] {
  const out: DiagnoseLine[] = [];
  const key = input.apiKey?.trim() ?? "";
  const num = input.projectNumber?.trim() ?? "";
  const clientId = input.clientId?.trim() ?? "";

  if (!key) out.push({ level: "error", text: "GOOGLE_PICKER_API_KEY tanımlı değil." });
  else if (key.endsWith(".apps.googleusercontent.com"))
    out.push({ level: "error", text: "GOOGLE_PICKER_API_KEY'e OAuth Client ID yazılmış. Credentials → API Keys altındaki anahtarı (AIza...) kullanın." });
  else if (key.startsWith("GOCSPX-"))
    out.push({ level: "error", text: "GOOGLE_PICKER_API_KEY'e OAuth client secret yazılmış. Credentials → API Keys altındaki anahtarı (AIza...) kullanın." });
  else if (!key.startsWith("AIza") || key.length !== 39)
    out.push({
      level: "error",
      text: `GOOGLE_PICKER_API_KEY bir Google API anahtarına benzemiyor (AIza ile başlayan 39 karakter olmalı; şu an ${key.length} karakter${key.startsWith("AIza") ? "" : ", AIza ile başlamıyor"}).`,
    });
  else out.push({ level: "ok", text: "API anahtarının biçimi doğru (AIza…, 39 karakter)." });

  if (!num) out.push({ level: "error", text: "GOOGLE_CLOUD_PROJECT_NUMBER tanımlı değil." });
  else if (!/^\d+$/.test(num))
    out.push({
      level: "error",
      text: "GOOGLE_CLOUD_PROJECT_NUMBER yalnızca rakam olmalı. Proje kimliği (ör. my-project-123) değil, Cloud ana sayfasındaki \"Project number\" yazılmalı.",
    });
  else out.push({ level: "ok", text: "Proje numarası yalnızca rakamlardan oluşuyor." });

  const clientNum = clientId.match(/^(\d+)-/)?.[1];
  if (clientNum && /^\d+$/.test(num)) {
    if (clientNum === num) out.push({ level: "ok", text: "Proje numarası, Drive OAuth istemcisinin projesiyle aynı." });
    else
      out.push({
        level: "error",
        text: `Proje numarası OAuth istemcisinin projesiyle uyuşmuyor. GOOGLE_CLIENT_ID'ye göre doğru numara: ${clientNum}. API anahtarı da bu projede oluşturulmalı.`,
      });
  }
  return out;
}

/** Google API hatasindaki "reason" degerini bulur (ErrorInfo.details veya errors[].reason). */
export function googleErrorReason(body: unknown): string | null {
  const err = (body as { error?: { details?: unknown; errors?: unknown; status?: unknown } } | null)?.error;
  if (!err) return null;
  if (Array.isArray(err.details)) {
    for (const d of err.details) {
      const r = (d as { reason?: unknown })?.reason;
      if (typeof r === "string") return r;
    }
  }
  if (Array.isArray(err.errors)) {
    for (const e of err.errors) {
      const r = (e as { reason?: unknown })?.reason;
      if (typeof r === "string") return r;
    }
  }
  return typeof err.status === "string" ? err.status : null;
}

/**
 * Anahtarla (OAuth'suz) bir Drive istegi atilir; Google'in hata nedeni anahtarin durumunu soyler.
 * Drive bu anahtarda kisitli olabilir: bu durumda anahtar gecerli ve site adresi kabul ediliyor demektir.
 */
export function classifyKeyProbe(status: number, body: unknown, origin: string): DiagnoseLine {
  const reason = googleErrorReason(body);
  switch (reason) {
    case "API_KEY_INVALID":
    case "keyInvalid":
      return { level: "error", text: "Google bu anahtarı tanımıyor (API_KEY_INVALID). Anahtar yanlış kopyalanmış ya da silinmiş; Credentials → API Keys'ten yeniden kopyalayın." };
    case "API_KEY_HTTP_REFERRER_BLOCKED":
      return {
        level: "error",
        text: `Anahtar bu siteden gelen isteklere kapalı (API_KEY_HTTP_REFERRER_BLOCKED). Application restrictions → Websites altına "${origin}/*" ekleyin.`,
      };
    case "API_KEY_IP_ADDRESS_BLOCKED":
    case "API_KEY_ANDROID_APP_BLOCKED":
    case "API_KEY_IOS_APP_BLOCKED":
      return { level: "error", text: `Anahtar yanlış türde kısıtlanmış (${reason}). Application restrictions → "Websites" seçilmeli.` };
    case "API_KEY_SERVICE_BLOCKED":
      return { level: "ok", text: "Anahtar geçerli ve site adresi kabul ediliyor (Drive bu anahtarda kapalı; Picker için sorun değil)." };
    case "SERVICE_DISABLED":
    case "accessNotConfigured":
      return { level: "ok", text: "Anahtar geçerli ve site adresi kabul ediliyor." };
    default:
      if (status === 401 || status === 403 || status === 200)
        return { level: "ok", text: "Anahtar geçerli ve site adresi kabul ediliyor." };
      return { level: "warn", text: `Google beklenmeyen bir yanıt verdi (HTTP ${status}${reason ? `, ${reason}` : ""}).` };
  }
}

/** Google hata yanitindaki ErrorInfo.metadata.consumer ("projects/123") -> anahtarin ait oldugu proje numarasi. */
export function keyConsumerProject(body: unknown): string | null {
  const details = (body as { error?: { details?: unknown } } | null)?.error?.details;
  if (!Array.isArray(details)) return null;
  for (const d of details) {
    const c = (d as { metadata?: { consumer?: unknown } })?.metadata?.consumer;
    if (typeof c === "string") {
      const m = c.match(/^projects\/(\d+)$/);
      if (m) return m[1];
    }
  }
  return null;
}

/** Anahtarin projesi ile GOOGLE_CLOUD_PROJECT_NUMBER karsilastirmasi. */
export function compareKeyProject(keyProject: string | null, projectNumber: string | undefined): DiagnoseLine {
  const num = projectNumber?.trim() ?? "";
  if (!keyProject)
    return { level: "warn", text: "Anahtarın hangi projeye ait olduğu Google yanıtından okunamadı." };
  if (keyProject === num) return { level: "ok", text: `Anahtar, proje numarasıyla aynı projede (${keyProject}).` };
  return {
    level: "error",
    text: `Anahtar BAŞKA bir projeye ait: anahtarın projesi ${keyProject}, GOOGLE_CLOUD_PROJECT_NUMBER ise ${num || "boş"}. Picker bu yüzden "geliştirici anahtarı geçersiz" der. Anahtarı ${num || "OAuth istemcisinin"} projesinde oluşturun (veya o projenin anahtarını kullanın).`,
  };
}
