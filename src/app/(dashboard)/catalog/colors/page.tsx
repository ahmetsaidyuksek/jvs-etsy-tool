import { redirect } from "next/navigation";

/** Renkler artik ayri sayfa (/colors). */
export default function OldColorsPage() {
  redirect("/colors");
}
