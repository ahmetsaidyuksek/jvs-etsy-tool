import "server-only";
import { getConnectionStatus } from "@/lib/etsy";
import { getConnectionInfo } from "@/lib/drive/connection";

/** Etsy bagli mi? (yalnizca varlik; token okunmaz) */
export async function isEtsyConnected(): Promise<boolean> {
  return (await getConnectionStatus()).connected;
}

/** Drive bagli mi? */
export async function isDriveConnected(): Promise<boolean> {
  return (await getConnectionInfo()) !== null;
}
