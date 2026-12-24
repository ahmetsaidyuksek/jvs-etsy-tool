# JVS architecture roadmap

## Phase 1: owner workspace and shop protection (current)

The application is still a private owner-only installation. The signed dashboard
session identifies the owner workspace and role; the session signing key is
separate from OAuth token encryption and also depends on APP_PASSWORD. Existing
v1 dashboard sessions expire on this release (sign in again with the same
password). Admin sessions, encrypted Etsy/Drive tokens, and existing records are
unchanged.

The current workspace is pinned to its original verified Etsy shop ID. A first
connection binds an empty workspace. An existing connection supplies the
identity for older installations. The binding survives disconnect; a different
shop is denied instead of mixing imported listings, sections, order history and
shop-specific settings. An unbound disconnected installation with existing shop
records needs an explicitly verified identity before reconnecting. No automatic
data deletion or reassignment. Token refreshes compare the previously loaded
encrypted refresh token to prevent stale connections overwriting new ones.

The binding uses the existing Setting table. No schema migration is required.
Etsy listing ownership and draft-only/Preview write locks are unchanged.

## Boundaries for subsequent phases

1. Workspace-owned catalog, colors, assets, suppliers and model variants.
2. Reusable designs and collections; separate internal collections from Etsy shop sections.
3. Product profiles and prepared products connecting catalog models and designs.
4. Shop-owned listings, sections, policies, production partners and external IDs.
5. Shop-owned orders, financial records and cost snapshots.
6. Workspace-owned research and ideas, with source and freshness metadata.
7. Workspace/shop-bound durable job queue, idempotency, audit and retry limits.
8. User accounts, membership, roles, multiple explicitly selected shops.
9. Link each primary workflow in the sidebar only after the workflow is stable.

Do not enable self-signup or a shop-switch selector until all repository reads,
writes, search, media, backup/restore, background jobs and admin access are
isolated and cross-workspace tests pass. Existing unscoped data belongs to
the private owner only. New users cannot reuse the owner workspace cookie.
Commercial Etsy access and all required individual consent must be in place
before opening external seller connections. Public Etsy taxonomy/search remain
separate from shop-authorized credentials.

## Phase 2: flexible catalog

Existing apparel models retain the size/color fields and existing IDs. A nullable
versioned productSpec enables arbitrary product attributes, zero to three Etsy-compatible
variation axes, base/combination USD costs and availability. Category-based presets
are editable suggestions, not Etsy taxonomy attribute IDs. Supplier names are stored
in an independent reusable normalized directory, with many-to-many model links;
no brands/suppliers/models are seeded. Suppliers never appear automatically in listings.
Flexible single-model profiles use the defined axes/costs and availability. Cross-model
flexible profiles remain blocked until incompatible axis composition is designed.
The additive migration preserves all existing data; apply to Preview before deploying.
