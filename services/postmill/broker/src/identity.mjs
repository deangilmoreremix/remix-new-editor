/**
 * Map a verified host-app identity to the identity Postmill sees.
 * Customers are NEVER merged across apps (or by email): `sub` and the synthetic email are namespaced by host app,
 * so Postmill's (providerId, provider) lookup and its unique (email, provider) constraint keep them apart.
 */
export function toPostmillIdentity(claims) {
  const app = String(claims.iss).toLowerCase().replace(/[^a-z0-9-]/g, '')
  const id = String(claims.sub).toLowerCase().replace(/[^a-z0-9_-]/g, '')
  return {
    sub: `${app}:${claims.sub}`,
    email: `${id}@${app}.sso.smartvid.app`,
    name: claims.name || (claims.email ? String(claims.email).split('@')[0] : id),
    picture: claims.picture || null,
    // Not read by Postmill; kept for audit and for the adapters.
    app: claims.iss,
    real_email: claims.email || null,
    org: claims.org || null,
  }
}
