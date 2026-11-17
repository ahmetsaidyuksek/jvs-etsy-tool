export class DriveError extends Error {
  constructor(
    message: string,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = "DriveError";
  }
}

export const NOT_CONNECTED = "Google Drive bağlı değil. Ayarlar'dan 'Google ile Bağlan'.";
export const INVALID_GRANT = "Google bağlantısı geçersiz, yeniden bağlanın.";
export const NOT_CONFIGURED =
  "Google Drive yapılandırılmamış. GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ve GOOGLE_REDIRECT_URI ortam değişkenlerini ayarlayın.";
