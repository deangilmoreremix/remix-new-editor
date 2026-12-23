const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * The workspace name Postmill creates for a first-time customer (it is what its "Company" prompt would have asked).
 * Only ever derived from the host-signed handoff (`company` claim, if the host sends one) or the app's label from the
 * broker's own SSO_HOST_APPS config. It never comes from a browser-supplied value.
 */
export function workspaceName(claims, hostApp) {
  return cleanText(claims.company, 128) || `${cleanText(hostApp?.label, 100) || cleanText(claims.iss, 100) || 'SmartVideo'} workspace`
}

/**
 * Map a verified host-app identity to the identity Postmill sees.
 * Customers are NEVER merged across apps (or by email): `sub` and the synthetic email are namespaced by host app,
 * so Postmill's (providerId, provider) lookup and its unique (email, provider) constraint keep them apart.
 */
export function toPostmillIdentity(claims, hostApp) {
  const app = String(claims.iss).toLowerCase().replace(/[^a-z0-9-]/g, '')
  const id = String(claims.sub).toLowerCase().replace(/[^a-z0-9_-]/g, '')
  return {
    sub: `${app}:${claims.sub}`,
    email: `${id}@${app}.sso.smartvid.app`,
    name: claims.name || (claims.email ? String(claims.email).split('@')[0] : id),
    picture: claims.picture || null,
    // Read by Postmill (patch 0006) to name the organization it creates at first sign-in, so no "Company" prompt is shown.
    company: workspaceName(claims, hostApp),
    // Not read by Postmill; kept for audit and for the adapters.
    app: claims.iss,
    real_email: claims.email || null,
    org: claims.org || null,
  }
}
