# JVS architecture

## Owner workspace and shop protection

Authentication now has independent user accounts, revocable database sessions and workspace memberships. Login/register are normal screens, with optional Google registration and login. An existing owner account is preserved by the additive migration. In an existing non-empty database, the explicitly reserved owner email may claim the original workspace only by proving the previous site password in the normal login form. An explicitly approved empty Preview reset may instead allow the first normal registration with no prior password (Vercel Preview protection stays enabled); server checks fail closed if any business rows exist. Public registration is closed in production while the app is being converted.

Google identity uses separate OAuth settings, authorization code + PKCE, encrypted state, nonce and signature/audience/issuer validation. Google registration creates an independent workspace, never auto-merges with existing password accounts. Encrypted Etsy/Drive credentials remain unchanged.

## Workspace data and shop selection

The business scope resolves the session, workspace membership and signed shop preference for each request. Registry checks exclude archived connections from active selection. All Shops provides aggregated reads. Server actions validate a session-bound selection digest to catch stale tabs. Scheduled work resolves its workspace and optional shop through `withJobScope` and the current owner membership.

The business migration assigns existing records to the preserved owner workspace. Shop-specific history requires an unambiguous verified shop. Catalog, profiles, designs and Drive belong to a workspace. Section mappings, shop profile overrides, generated mockups, listings, sales and sync records follow the shop selection. The scoped Prisma client applies ownership predicates and stamps new records. Identity services and the platform database client require explicit authorization and ownership checks.

The original connection keeps its protected shop binding across disconnects. Each managed credential is encrypted with its workspace, record ID and token purpose. Refresh compares the previously loaded encrypted token. Listing ownership, draft-only publication and Preview write restrictions apply across shops. The product wizard validates the displayed target again before starting generation. Sales reports group orders by currency.

The weekly v3 seller backup runs per connected workspace. It includes active and archived shop history and approved business settings. Recovery requires an empty workspace target, matching migration history, registry identities and valid ownership links. Platform identities, credentials and marketplace bindings are provisioned separately. See [seller recovery](BACKUP.md) and [reviewed fields](src/lib/backup/policy.ts).

Commercial Etsy access, seller consent and isolation verification remain release prerequisites for public onboarding.

## Flexible catalog

Existing apparel models retain the size/color fields and existing IDs. A nullable
versioned productSpec enables arbitrary product attributes, zero to three Etsy-compatible
variation axes, base/combination USD costs and availability. Category-based presets
are editable suggestions, not Etsy taxonomy attribute IDs. Supplier names are stored
in an independent reusable normalized directory, with many-to-many model links;
no brands/suppliers/models are seeded. Suppliers never appear automatically in listings.
Flexible single-model profiles use the defined axes/costs and availability. Cross-model
flexible profiles remain blocked until incompatible axis composition is designed.
The additive migration preserves all existing data; apply to Preview before deploying.
