/** Until business queries are scoped, only the migrated owner may reach them.
 * Keep this exact allowlist small; account and workspace pages have no shop reads. */
export function canAccessBusiness(session: { legacyAccess: boolean } | null): boolean {
  return session?.legacyAccess === true;
}
export function isolatedAccountPath(path: string): boolean {
  return path === "/workspace" || path === "/account" || path === "/settings/account" || path === "/shops" || path === "/settings/shops" || path === "/api/etsy/connect" || path === "/api/etsy/callback";
}
