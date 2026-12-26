import { isDriveConfigured } from "@/lib/drive/client";
import { getConnectionInfo } from "@/lib/drive/connection";
import { DriveCard } from "./drive-card";
import { isPickerConfiguredOnServer } from "@/lib/drive/picker-config";
import { withAccountDrive } from "@/lib/business-scope";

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
    const drive=await getConnectionInfo();
    return <section id="drive" className="scroll-mt-20">
      <DriveCard configured={isDriveConfigured()} email={drive?.email??null} connected={drive!==null} rootId={drive?.rootFolderId??null} rootName={drive?.rootFolderName??null} redirectOrigin={googleRedirectOrigin()} pickerConfigured={isPickerConfiguredOnServer()} flash={{connected,error}}/>
    </section>;
  });
}
