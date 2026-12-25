export function workspacePath(path: string): boolean {
  return ["/catalog", "/profiles", "/designs", "/colors", "/mockup-templates", "/activity", "/trash", "/api/profiles", "/sections", "/api/drive/file", "/api/drive/thumbnail/media", "/api/drive/thumbnail/file", "/api/drive/thumbnail/drive", "/api/drive/thumbnail/sku"]
    .some(root => path === root || path.startsWith(root + "/"));
}

export function selectedShopPath(path: string): boolean {
  return path.startsWith("/listings/") || path === "/api/bulk/export" ||
    path.startsWith("/api/drive/thumbnail/listing-image/");
}

export function accessiblePath(path: string, selectedId: string | null, legacyBusiness: boolean) {
  return path === "/new-product" || workspacePath(path) || isolatedAccountPath(path) || legacyBusiness ||
    (selectedId !== null && (scopedShopPath(path) || (selectedId !== "all" && selectedShopPath(path))));
}
export function canAccessBusiness(session: { legacyAccess: boolean } | null): boolean {
  return session?.legacyAccess === true;
}
export function scopedShopPath(path: string): boolean {
  return path === "/" || path === "/listings" || path === "/sales" || path === "/settings";
}
export function isolatedAccountPath(path: string): boolean {
  if(path==="/api/google/connect" || path==="/api/google/callback" || path==="/account/browser" || path==="/managed")return true;
  return ["/api/shops/directory","/groups","/team","/team/online","/account/sessions","/api/account/presence","/assigned","/library","/api/assigned/file","/api/assigned/export"].includes(path) || path === "/workspace" || path === "/account" || path === "/settings/account" || path === "/shops" || path === "/settings/shops" || path === "/api/etsy/connect" || path === "/api/etsy/callback";
}
