# JVS architecture

## Owner workspace and shop protection

Authentication now has independent user accounts, revocable database sessions and workspace memberships. Login/register are normal screens, with optional Google registration and login. An existing owner account is preserved by the additive migration. In an existing non-empty database, the explicitly reserved owner email may claim the original workspace only by proving the previous site password in the normal login form. An explicitly approved empty Preview reset may instead allow the first normal registration with no prior password (Vercel Preview protection stays enabled); server checks fail closed if any business rows exist. Public registration is closed in production while the app is being converted.

Google identity uses separate OAuth settings, authorization code + PKCE, encrypted state, nonce and signature/audience/issuer validation. Google registration creates an independent workspace, never auto-merges with existing password accounts. Encrypted Etsy/Drive credentials remain unchanged. The seller's Drive backup excludes all Auth* records to prevent cross-account credential exposure.

All legacy business tables are still unscoped. Only the preserved owner workspace can access current business pages, APIs and actions. New accounts can use their own account and isolated workspace onboarding only; business features and marketplace connection remain blocked until database-level data ownership and per-workspace OAuth are implemented. Never expose unscoped business data to registered users. The user provided approval to add accounts, not to share the owner's old shop records.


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

Do not enable self-signup or a shop-switch selector until all repository reads,
writes, search, media, backup/restore, background jobs are
isolated and cross-workspace tests pass. Existing unscoped data belongs to
the private owner only. New users cannot reuse the owner workspace cookie.
Commercial Etsy access and all required individual consent must be in place
before opening external seller connections. Public Etsy taxonomy/search remain
separate from shop-authorized credentials.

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
