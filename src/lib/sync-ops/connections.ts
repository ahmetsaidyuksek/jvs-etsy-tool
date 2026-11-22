import "server-only";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive/connection";

/** Etsy bagli mi? (yalnizca varlik; token okunmaz) */
export async function isEtsyConnected(): Promise<boolean> {
  return (await prisma.etsyConnection.count()) > 0;
}

/** Drive bagli mi? */
export async function isDriveConnected(): Promise<boolean> {
  return (await getConnectionInfo()) !== null;
}
