export const permissions = [
  "sales.count","sales.details","sales.buyer","sales.revenue","sales.cost","sales.profit","sales.export","sales.expenses",
  "listings.view","listings.create","listings.edit","listings.price","listings.delete","listings.push",
  "sections.view","sections.sync","designs.view","designs.folder","designs.upload","designs.download","designs.edit","designs.delete",
  "profiles.use","profiles.create","profiles.generate","mockups.view","mockups.edit","mockups.download",
  "resources.use","resources.copy","resources.edit","resources.share","settings.view","settings.edit",
  "settings.shipping","settings.returns","settings.readiness","settings.partners",
  "sync.preview","sync.apply","activity.own","activity.shop","trash.restore",
] as const;
export type Permission = typeof permissions[number];

export function effectivePermissions(role: string, overrides: string): Permission[] {
  try {
    const base: unknown = JSON.parse(role);
    const patch = JSON.parse(overrides);
    if (!Array.isArray(base) || !patch || Array.isArray(patch) || typeof patch !== "object") return [];
    return permissions.filter(key => Object.hasOwn(patch, key) ? patch[key] === true : base.includes(key));
  } catch { return []; }
}

const dependencies: Partial<Record<Permission, Permission[]>> = {
  "sales.expenses":["sales.cost"],"sales.buyer":["sales.details"], "sales.profit":["sales.revenue","sales.cost"], "sales.export":["sales.details"],
  "listings.create":["listings.view"],"listings.edit":["listings.view"],"listings.delete":["listings.view"],
  "listings.price":["listings.view"],"listings.push":["listings.view"],"sections.sync":["sections.view"],
  "designs.folder":["designs.view"],"designs.upload":["designs.view"],"designs.download":["designs.view"],
  "designs.edit":["designs.view"],"designs.delete":["designs.view"],"mockups.edit":["mockups.view"],
  "mockups.download":["mockups.view"],"settings.edit":["settings.view"],"sync.preview":["listings.view"],"sync.apply":["sync.preview","listings.view"],
  "profiles.generate":["profiles.use","designs.view","listings.view","listings.create"],"resources.copy":["resources.use"],"resources.edit":["resources.use"],
  "resources.share":["resources.use"],
  "settings.shipping":["settings.view","settings.edit"],"settings.returns":["settings.view","settings.edit"],
  "settings.readiness":["settings.view","settings.edit"],"settings.partners":["settings.view","settings.edit"],
};
export function missingPermissions(keys: readonly Permission[]): Permission[] {
  return [...new Set(keys.flatMap(k => dependencies[k] ?? []))].filter(k=>!keys.includes(k));
}
export const availablePermissions = permissions;
