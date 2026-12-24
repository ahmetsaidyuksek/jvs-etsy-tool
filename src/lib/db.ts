import "server-only";
import { createPrismaClient } from "@/lib/prisma-factory";
import type { PrismaClient } from "@/generated/prisma/client";

// Gelistirmede hot reload sirasinda her yuklemede yeni baglanti acilmasin diye globalde tutulur.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

import { scopedClient } from "./scoped-data";

export const platformPrisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = platformPrisma;
}

export const prisma = scopedClient(platformPrisma);
export const sharedPrisma = scopedClient(platformPrisma, true);
