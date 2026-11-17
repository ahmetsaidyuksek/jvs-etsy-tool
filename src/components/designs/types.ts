import type { InkTone } from "@/lib/profiles/types";

export type DesignCardDTO = {
  id: string;
  displayName: string;
  fileName: string;
  inkTone: InkTone;
  isMissing: boolean;
  /** Bu tasarimin hangi profillerle ilana donusturuldugu */
  listedWith: { profileName: string; count: number }[];
  /** Bu tasarimin ilan oldugu profillerin kimlikleri (benzersiz) */
  listedProfileIds: string[];
};
