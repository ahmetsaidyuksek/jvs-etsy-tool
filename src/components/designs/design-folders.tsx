import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { connection } from "next/server";
import { SectionsManager } from "@/components/sections/sections-manager";
import { getConnectionInfo } from "@/lib/drive";
import { getConnectionStatus } from "@/lib/etsy";
import { listSections } from "@/lib/repositories/sections";
import { prisma } from "@/lib/db";

export async function DesignFolders() {
  await requireOwnerWorkspaceSession();
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [sections, etsy, drive, categories] = await Promise.all([listSections(), getConnectionStatus(), getConnectionInfo(), prisma.catalogCategory.findMany({ select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] })]);
  return <SectionsManager sections={sections} etsyConnected={etsy.connected} driveConnected={drive !== null} categories={categories} />;
}
