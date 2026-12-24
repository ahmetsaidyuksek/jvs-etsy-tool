// Use only from browser storage readers/writers. The dashboard root is
// rendered before hydration, including after a shop switch.
export function storageKeyForView(key: string, workspaceOnly = false) {
  const root = typeof document === "undefined" ? undefined : document.querySelector<HTMLElement>("[data-workspace][data-shop]");
  if (!root?.dataset.workspace) throw new Error("Missing workspace");
  return JSON.stringify([root.dataset.workspace, workspaceOnly ? null : root.dataset.shop, key]);
}
