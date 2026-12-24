// The current installation supports exactly one private owner workspace.
// Never infer tenant identity from URL parameters or client input.
export const OWNER_WORKSPACE_ID = "owner" as const;
export const OWNER_PRINCIPAL = Object.freeze({
  sub: "owner",
  workspaceId: OWNER_WORKSPACE_ID,
  role: "owner",
} as const);
export type OwnerPrincipal = typeof OWNER_PRINCIPAL;

// Namespaced settings are a bridge for the existing single-workspace database.
// Multiple logins stay disabled until every data-access path is tenant-scoped.
export const WORKSPACE_ETSY_SHOP_KEY = `workspace:${OWNER_WORKSPACE_ID}:etsy_shop_id`;

export class WorkspaceShopError extends Error {
  constructor(public readonly code: "shopMismatch" | "shopUnknown" | "noShop" | "connectionChanged") {
    super(code);
    this.name = "WorkspaceShopError";
  }
}
export const WORKSPACE_SHOP_ERROR_KEYS = {
  shopMismatch: "st.conn.errShopMismatch", shopUnknown: "st.conn.errShopUnknown",
  noShop: "st.conn.errNoShop", connectionChanged: "st.conn.errConnectionChanged",
} as const;
