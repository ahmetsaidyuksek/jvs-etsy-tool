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

  if (!key) out.push({ level: "error", text: "GOOGLE_PICKER_API_KEY is missing." });
  else if (key.endsWith(".apps.googleusercontent.com"))
    out.push({ level: "error", text: "Replace the OAuth client ID with an API key from Credentials → API Keys." });
  else if (key.startsWith("GOCSPX-"))
    out.push({ level: "error", text: "Replace the OAuth secret with an API key from Credentials → API Keys." });
  else if (!key.startsWith("AIza") || key.length !== 39)
    out.push({
      level: "error",
      text: `Expected a 39-character Google API key starting with AIza. Found ${key.length} characters${key.startsWith("AIza") ? "" : ", missing AIza prefix"}.`,
    });
  else out.push({ level: "ok", text: "Valid API key format (AIza…, 39 characters)." });

  if (!num) out.push({ level: "error", text: "GOOGLE_CLOUD_PROJECT_NUMBER is missing." });
  else if (!/^\d+$/.test(num))
    out.push({
      level: "error",
      text: "Use the numeric Google Cloud project number.",
    });
  else out.push({ level: "ok", text: "The project number is numeric." });

  const clientNum = clientId.match(/^(\d+)-/)?.[1];
  if (clientNum && /^\d+$/.test(num)) {
    if (clientNum === num) out.push({ level: "ok", text: "The project number matches the Drive OAuth client." });
    else
      out.push({
        level: "error",
        text: `OAuth project mismatch. Use project ${clientNum} for both the project number and API key.`,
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
      return { level: "error", text: "Google rejected this key (API_KEY_INVALID). Copy the key again from Credentials → API Keys." };
    case "API_KEY_HTTP_REFERRER_BLOCKED":
      return {
        level: "error",
        text: `Site blocked (API_KEY_HTTP_REFERRER_BLOCKED). Add ${origin}/* under Application restrictions → Websites.`,
      };
    case "API_KEY_IP_ADDRESS_BLOCKED":
    case "API_KEY_ANDROID_APP_BLOCKED":
    case "API_KEY_IOS_APP_BLOCKED":
      return { level: "error", text: `Incorrect key restriction (${reason}). Select Websites.` };
    case "API_KEY_SERVICE_BLOCKED":
      return { level: "ok", text: "Key and site accepted. Drive is disabled on this key, which is fine for Picker." };
    case "SERVICE_DISABLED":
    case "accessNotConfigured":
      return { level: "ok", text: "Key and site accepted." };
    default:
      if (status === 401 || status === 403 || status === 200)
        return { level: "ok", text: "Key and site accepted." };
      return { level: "warn", text: `Unexpected Google response (HTTP ${status}${reason ? `, ${reason}` : ""}).` };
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
    return { level: "warn", text: "Google did not identify the project for this key." };
  if (keyProject === num) return { level: "ok", text: `Key matches project ${keyProject}.` };
  return {
    level: "error",
    text: `Key project ${keyProject} differs from GOOGLE_CLOUD_PROJECT_NUMBER ${num || "empty"}. Use a key from project ${num || "OAuth istemcisinin"}.`,
  };
}
