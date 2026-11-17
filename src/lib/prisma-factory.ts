// Prisma istemci fabrikasi. "server-only" icermez.
// Uygulama icinde dogrudan kullanmayin: @/lib/db icindeki singleton'i kullanin.
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@/generated/prisma/client";

export function createPrismaClient(): PrismaClient {
  const url = process.env.DATABASE_URL || "file:./dev.db";
  // Yerel SQLite'ta token gerekmez; Turso'da TURSO_AUTH_TOKEN zorunludur.
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
  const adapter = new PrismaLibSql({ url, authToken });
  return new PrismaClient({ adapter });
}
