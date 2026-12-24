# JVS architecture

## Owner workspace and shop protection

The application remains a private owner-only installation. A one-time setup requires the previous APP_PASSWORD, creates the fixed owner account with a salted scrypt password hash, and issues a domain-separated signed session envelope backed by an expiring database session. The bootstrap password is never accepted as a normal login and can be removed after verification. Previous shared-password cookies are rejected; existing Etsy/Drive encryption and business records are unchanged.

Google identity sign-in uses separate OAuth settings, authorization code + PKCE, encrypted state, a nonce, and issuer/audience/signature/verified email validation. Only an explicitly linked Google subject can sign in; linking requires recent password authentication, and never auto-links by email. Password changes and sign-out-all increment the account session version. The proxy and server data entry points verify the actual database session. Registration remains closed.

Apply the additive owner-auth migration separately in Preview before deploying. On database restore, invalidate AuthSession and AuthRateLimit rows before opening access.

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
