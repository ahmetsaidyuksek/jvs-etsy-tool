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
import { HardDrive, ChevronDown } from "lucide-react";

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
    const [drive,{t,locale}] = await Promise.all([getConnectionInfo(),getT()]);
    const areas=drive?await workspaceAreas():[];
  const choices=drive?.rootFolderId?await readDestinations(drive.rootFolderId):{};
    const d = driveWorkspace[locale];
    return <details id="drive" open={params.drive==="1"||connected||!!error} className="group/drive scroll-mt-20 rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 p-4 text-sm font-semibold">
        <HardDrive className="size-4 text-primary"/>{t("st.drive.title")}
        <span className="ml-auto text-xs font-normal text-muted-foreground">{t(drive?"st.drive.connected":"st.drive.notConnected")}</span>
        <ChevronDown className="size-4 group-open/drive:rotate-180"/>
      </summary>
      <div className="space-y-3 p-3 pt-0">
        <p className="px-1 text-sm text-muted-foreground">{drive?d.layout:d.warning}</p>
        <DriveCard configured={isDriveConfigured()} email={drive?.email??null} connected={drive!==null} rootId={drive?.rootFolderId??null} rootName={drive?.rootFolderName??null} redirectOrigin={googleRedirectOrigin()} pickerConfigured={isPickerConfiguredOnServer()} flash={{connected,error}}/>
        {drive && <DriveFolders key={JSON.stringify([drive.rootFolderId,areas])} initial={blueprint(areas,choices)}/>}
        {drive && <DriveMove key={drive.rootFolderId}/>}
      </div>
    </details>;
  });
}
