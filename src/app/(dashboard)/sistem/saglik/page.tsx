import { redirect } from "next/navigation";

/** Senkronlar Ayarlar > Senkron'a ve ust cubuktaki Senkron paneline tasindi. */
export default function SyncCenterRedirect() {
  redirect("/settings#senkron");
}
