export class DriveError extends Error {
  constructor(
    message: string,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = "DriveError";
  }
}

export const NOT_CONNECTED = "Connect Google Drive in Settings.";
export const INVALID_GRANT = "Reconnect your Google account.";
export const NOT_CONFIGURED =
  "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI to enable Google Drive.";
