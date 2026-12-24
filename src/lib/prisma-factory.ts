// Prisma istemci fabrikasi. "server-only" icermez.
// Uygulama icinde dogrudan kullanmayin: @/lib/db icindeki singleton'i kullanin.
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { databaseTarget } from "./database-target";
import { PrismaClient } from "@/generated/prisma/client";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Yalnızca staging dışındaki geçici önizlemeler boş bir kopyayla başlar.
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
  const adapter = new PrismaLibSql({ ...databaseTarget(process.env, temporaryPreviewUrl), intMode: "bigint" });
  return new PrismaClient({ adapter });
}
