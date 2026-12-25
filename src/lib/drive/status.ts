import "server-only";
import { withAssigned } from "@/lib/team/delegate";
import type { AuthSession } from "@/lib/auth/store";
import { getBusinessScope } from "@/lib/business-scope";
import { FOLDER_MIME, probeWorkspaceRoot } from "./client";

// Never return provider metadata, folder IDs, account details or error messages.
export function checkAssignedDrive(session: AuthSession, id: string) {
  return withAssigned(session, id, "settings.view", async access => {
    if (!access.isAdmin) throw Error("Admin required");
    const root = await probeWorkspaceRoot();
    await (await getBusinessScope()).delegated!.recheck();
    return !!root && !root.trashed && root.mimeType === FOLDER_MIME;
  });
}
