// Prisma istemci fabrikasi. "server-only" icermez.
// Uygulama icinde dogrudan kullanmayin: @/lib/db icindeki singleton'i kullanin.
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@/generated/prisma/client";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Her Preview sunucusu boş bir kopyayla başlar. Üretim bağlantısına geri dönme.
let previewUrl: string | undefined;
function temporaryPreviewUrl() {
  if (!previewUrl) {
    const file = join(mkdtempSync(join(tmpdir(), "etsy-preview-")), "preview.db");
    copyFileSync(join(process.cwd(), "preview-template.db"), file);
    previewUrl = pathToFileURL(file).href;
  }
  return previewUrl;
}

export function createPrismaClient(): PrismaClient {
  if (process.env.VERCEL_ENV === "preview") {
    return new PrismaClient({ adapter: new PrismaLibSql({ url: temporaryPreviewUrl() }) });
  }
  const url = process.env.DATABASE_URL || "file:./dev.db";
  // Yerel SQLite'ta token gerekmez; Turso'da TURSO_AUTH_TOKEN zorunludur.
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
  const adapter = new PrismaLibSql({ url, authToken });
  return new PrismaClient({ adapter });
}
