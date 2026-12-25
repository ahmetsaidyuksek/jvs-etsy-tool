import {templateDraft} from "@/lib/drive/template-store";
import {TemplateDesigner} from "./template-designer";
import {readDestinations} from "@/lib/drive/destinations";
import {DriveMove} from "./drive-move";
import { blueprint,workspaceAreas } from "@/lib/drive/tree";
import { driveWorkspace } from "@/lib/i18n/dictionaries/drive-workspace";
import { getT } from "@/lib/i18n/server";
import { isDriveConfigured } from "@/lib/drive/client";
import { getConnectionInfo } from "@/lib/drive/connection";
import { DriveCard } from "./drive-card";
import { isPickerConfiguredOnServer } from "@/lib/drive/picker-config";
import { withAccountDrive } from "@/lib/business-scope";
import { DriveFolders } from "./feature-folders";

function googleRedirectOrigin(): string | null {
  try {
    return new URL(process.env.GOOGLE_REDIRECT_URI ?? "").origin;
  } catch {
    return null;
  }
}

export async function AccountDrive({params}:{params:Record<string,unknown>}) {
  return withAccountDrive(async () => {
    const connected=params.gconnected==="1",error=typeof params.gerror==="string"?params.gerror:null;
    const [drive,{locale}] = await Promise.all([getConnectionInfo(),getT()]);
    const areas=drive?await workspaceAreas():[];
    const choices=drive?.rootFolderId?await readDestinations(drive.rootFolderId):{};
    const draft=drive?.rootFolderId?await templateDraft(drive.rootFolderId):null;
    const d = driveWorkspace[locale];
    return <section id="drive" className="scroll-mt-20 space-y-4">
      <p className="px-1 text-sm text-muted-foreground">{drive?d.layout:d.warning}</p>
      <DriveCard configured={isDriveConfigured()} email={drive?.email??null} connected={drive!==null} rootId={drive?.rootFolderId??null} rootName={drive?.rootFolderName??null} redirectOrigin={googleRedirectOrigin()} pickerConfigured={isPickerConfiguredOnServer()} flash={{connected,error}}/>
      {draft && <TemplateDesigner key={draft.revision} initial={draft} shop={areas[0]?.name||"Luna"}/>}
      {drive && <DriveFolders key={JSON.stringify([drive.rootFolderId,areas])} initial={blueprint(areas,choices)}/>}
      {drive && <DriveMove key={drive.rootFolderId}/>}
    </section>;
  });
}
