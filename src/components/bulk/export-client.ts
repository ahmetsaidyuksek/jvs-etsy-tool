const EXPORT_GET_LIMIT = 150;

/** Secili (yoksa tum) ilanlari .xlsx olarak indirir. Hata olursa firlatir. */
export async function downloadListingsExport(ids: string[]): Promise<void> {
  const useGet = ids.length <= EXPORT_GET_LIMIT;
  const res = useGet
    ? await fetch(`/api/bulk/export${ids.length ? `?ids=${encodeURIComponent(ids.join(","))}` : ""}`)
    : await fetch("/api/bulk/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
  if (!res.ok) throw new Error("export");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `etsy-listings-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
