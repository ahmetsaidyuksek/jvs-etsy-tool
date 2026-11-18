/** Kullaniciya gosterilebilecek Turkce hata. Saf; "server-only" yok. */
export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncError";
  }
}
