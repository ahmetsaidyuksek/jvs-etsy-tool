import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { platformPrisma, prisma } from "@/lib/db";
import { profileModelIds } from "@/lib/brand-catalog/multi-profile";

// Profiles store their model references as JSON. They cannot be scoped by a
// Prisma relation filter, so check the whole set before rendering or generating.
export async function availableProfiles(ids: readonly string[]) {
  const { grants, workspaceId } = await getBusinessScope();
  if (!grants?.CatalogModel && !grants?.MockupColor) return new Set(ids);
  const rows = await prisma.listingProfile.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, catalogStyle: true, catalogModels: true },
  });
  const allowed = grants.CatalogModel && new Set(grants.CatalogModel);
  const models = new Map(rows.map(row => [row.id, profileModelIds(row)]));
  const unavailable = new Set<string>();
  if (grants.MockupColor) {
    // Dropping one color silently changes the profile's variation matrix.
    // Require the entire model palette or a separate profile before generating.
    const candidates = [...new Set([...models.values()].flat())].filter(id => !allowed || allowed.has(id));
    // Only read forbidden references as a yes/no rejection for IDs that
    // already passed both scoped profile and catalog grant checks.
    const hidden = await platformPrisma.catalogModelColor.findMany({
      where: { workspaceId, modelId: { in: candidates }, colorId: { notIn: grants.MockupColor } },
      select: { modelId: true }, distinct: ["modelId"],
    });
    for (const link of hidden) unavailable.add(link.modelId);
  }
  return new Set(rows.filter(row => (models.get(row.id) ?? []).every(id =>
    (!allowed || allowed.has(id)) && !unavailable.has(id),
  )).map(row => row.id));
}
